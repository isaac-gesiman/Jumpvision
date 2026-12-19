import type {
  CalibrationBaseline,
  JumpCandidate,
  JumpPhase,
} from '../types';
import type { BodyFeatures } from '../types/vision';
import { clamp, lerp, mean, median } from '../utils/math';

export interface JumpDetectorConfig {
  /** Subida mínima dos ombros (em escala de tronco) para iniciar a impulsão. */
  riseThresholdRatio: number;
  /** Fração do pico em que a descida já conta como início do pouso. */
  landingPeakFactor: number;
  landingMinRatio: number;
  landingMaxRatio: number;
  /** Altura máxima dos ombros (em escala de tronco) para considerar o corpo no chão. */
  groundedRatio: number;
  minAirTimeMs: number;
  maxAirTimeMs: number;
  confirmMs: number;
  landingTimeoutMs: number;
  hardMinIntervalMs: number;
  adaptiveMinFactor: number;
  adaptiveMinCeilingMs: number;
  /** Suavização da postura em pé quando o corpo está parado e no chão. */
  stanceAdapt: number;
  /** Variação máxima da escala do tronco em relação à calibração (afastar/aproximar). */
  maxScaleRatio: number;
  maxPeakLift: number;
  minPeakLift: number;
  minQuality: number;
  autoWindowMs: number;
  autoMinSpanMs: number;
  autoShoulderRange: number;
  autoHipRange: number;
  autoFootRange: number;
  autoScaleRange: number;
}

export const DEFAULT_JUMP_CONFIG: JumpDetectorConfig = {
  // O salto é medido pela subida dos ombros em relação à postura real em pé
  // (ver stanceCoreY), normalizada pela escala de tronco da calibração. Isso
  // dá a folga do corpo em relação ao chão sem depender dos pés (que podem
  // sair do quadro) nem dos joelhos (agachar/estender não conta como salto).
  // Calibrado em vídeos reais: saltos de polichinelo a ~0,15–0,45 escala de
  // tronco; o pouso com pernas abertas fica ~0,02–0,1 abaixo da postura em pé.
  riseThresholdRatio: 0.035,
  landingPeakFactor: 0.28,
  landingMinRatio: 0.03,
  landingMaxRatio: 0.09,
  groundedRatio: 0.11,
  minAirTimeMs: 70,
  maxAirTimeMs: 800,
  confirmMs: 30,
  landingTimeoutMs: 300,
  hardMinIntervalMs: 120,
  adaptiveMinFactor: 0.5,
  adaptiveMinCeilingMs: 320,
  stanceAdapt: 0.1,
  maxScaleRatio: 1.35,
  maxPeakLift: 0.62,
  minPeakLift: 0.045,
  minQuality: 0.15,
  autoWindowMs: 650,
  autoMinSpanMs: 480,
  autoShoulderRange: 0.045,
  autoHipRange: 0.04,
  autoFootRange: 0.05,
  autoScaleRange: 0.07,
};

export type JumpCycleEventType =
  | 'none'
  | 'calibrated'
  | 'takeoff'
  | 'candidate'
  | 'rejected'
  | 'lost';

export interface JumpCycleEvent {
  type: JumpCycleEventType;
  phase: JumpPhase;
  candidate: JumpCandidate | null;
  reason: string | null;
  baselineReady: boolean;
}

interface AutoSample {
  at: number;
  hipY: number;
  shoulderY: number;
  footY: number;
  bodyScale: number;
}

function span(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.max(...values) - Math.min(...values);
}

function fallbackShoulderY(baseline: CalibrationBaseline): number {
  // Linhas de base antigas (sem shoulderY): aproxima pelos ombros um tronco
  // acima do quadril.
  return baseline.shoulderY ?? baseline.hipY - baseline.bodyScale;
}

/**
 * Detecta ciclos completos de salto (impulsão → elevação → pouso →
 * confirmação) usando a subida dos ombros em relação à postura em pé como
 * medida de folga do corpo em relação ao chão.
 *
 * O ângulo dos joelhos não participa da decisão, e os pés não precisam estar
 * visíveis: a postura em pé é aprendida de forma robusta (ignorando
 * agachamentos e aterrissagens) e cada salto é confirmado no primeiro frame
 * de chão após o pouso.
 */
export class JumpCycleDetector {
  private readonly config: JumpDetectorConfig;
  private baseline: CalibrationBaseline | null = null;
  /**
   * Altura dos ombros na postura em pé (nível de apoio do tronco). É ajustada
   * devagar apenas quando o corpo está parado e próximo do chão, para não
   * perseguir agachamentos antes do salto nem afundar nas aterrissagens.
   */
  private stanceCoreY = 0;
  private stanceHipY = 0;
  private phase: JumpPhase = 'STANDING';
  private takeoffAt = 0;
  private landingAt = 0;
  private peakCoreLift = 0;
  private peakHipLift = 0;
  private peakFootClearance = 0;
  private maxScaleRatio = 1;
  private postureBreak = false;
  private takeoffStreak = 0;
  private lastCandidateAt = -Infinity;
  private recentIntervals: number[] = [];
  private autoSamples: AutoSample[] = [];
  private previousCenterX: number | null = null;
  private previousCenterXAt = 0;
  private previousCore: { y: number; at: number } | null = null;
  private lostFrames = 0;
  private lastHorizontalVelocity = 0;
  private awaitingGround = false;

  constructor(baseline: CalibrationBaseline | null, config: Partial<JumpDetectorConfig> = {}) {
    this.config = { ...DEFAULT_JUMP_CONFIG, ...config };
    if (baseline) this.setBaseline(baseline);
  }

  getPhase(): JumpPhase {
    return this.phase;
  }

  hasBaseline(): boolean {
    return this.baseline !== null;
  }

  getBaseline(): CalibrationBaseline | null {
    return this.baseline ? { ...this.baseline } : null;
  }

  setBaseline(baseline: CalibrationBaseline): void {
    this.baseline = { ...baseline };
    this.stanceCoreY = fallbackShoulderY(baseline);
    this.stanceHipY = baseline.hipY;
    this.autoSamples = [];
    this.awaitingGround = false;
    this.resetCycle();
  }

  resetBaseline(): void {
    this.baseline = null;
    this.stanceCoreY = 0;
    this.stanceHipY = 0;
    this.autoSamples = [];
    this.previousCenterX = null;
    this.previousCenterXAt = 0;
    this.previousCore = null;
    this.awaitingGround = false;
    this.resetCycle();
  }

  resetCycle(): void {
    this.phase = 'STANDING';
    this.takeoffStreak = 0;
    this.takeoffAt = 0;
    this.landingAt = 0;
    this.peakCoreLift = 0;
    this.peakHipLift = 0;
    this.peakFootClearance = 0;
    this.maxScaleRatio = 1;
    this.postureBreak = false;
  }

  getAdaptiveMinIntervalMs(): number {
    if (this.recentIntervals.length === 0) {
      return this.config.hardMinIntervalMs;
    }
    const med = median(this.recentIntervals.slice(-8));
    return clamp(
      med * this.config.adaptiveMinFactor,
      this.config.hardMinIntervalMs,
      this.config.adaptiveMinCeilingMs,
    );
  }

  process(body: BodyFeatures, now: number): JumpCycleEvent {
    const baseEvent: JumpCycleEvent = {
      type: 'none',
      phase: this.phase,
      candidate: null,
      reason: null,
      baselineReady: this.baseline !== null,
    };

    const essentialVisible =
      body.essentialVisible ?? (body.fullBodyVisible && body.feetVisible);
    if (!essentialVisible || body.confidence < 0.36) {
      const wasAirborne = this.phase !== 'STANDING';
      this.lostFrames += 1;
      this.autoSamples = [];
      this.resetCycle();
      this.previousCore = null;
      return {
        ...baseEvent,
        type: wasAirborne || this.lostFrames > 3 ? 'lost' : 'none',
        phase: this.phase,
        reason: 'tracking',
      };
    }
    this.lostFrames = 0;

    if (!this.baseline) {
      return this.tryAutoCalibrate(body, now);
    }

    const cfg = this.config;
    const baseline = this.baseline;
    // Normaliza pela escala da calibração: a escala instantânea cresce durante
    // o salto (tronco comprimido/estendido) e distorceria a altura do voo.
    const scale = baseline.bodyScale;
    const coreLift = (this.stanceCoreY - body.shoulderY) / scale;
    const hipLift = (this.stanceHipY - body.hipY) / scale;
    const footClearance = (baseline.floorY - body.footY) / scale;

    let coreVelocity = 0;
    if (this.previousCore && now > this.previousCore.at + 1) {
      // Positivo quando os ombros descem (y aumenta); negativo quando sobem.
      coreVelocity =
        (body.shoulderY - this.previousCore.y) /
        scale /
        ((now - this.previousCore.at) / 1000);
    }
    this.previousCore = { y: body.shoulderY, at: now };

    let horizontalVelocity = 0;
    if (this.previousCenterX !== null && now > this.previousCenterXAt) {
      horizontalVelocity =
        (body.centerX - this.previousCenterX) /
        ((now - this.previousCenterXAt) / 1000);
    }
    this.previousCenterX = body.centerX;
    this.previousCenterXAt = now;

    // Aprende a postura em pé somente quando o corpo está calmo e o tronco
    // está na altura de apoio (coreLift perto de zero). Agachamentos e
    // aterrissagens afundam os ombros (coreLift negativo) e são ignorados,
    // então a referência não "engole" o salto seguinte.
    if (this.phase === 'STANDING' && this.takeoffStreak === 0) {
      const calmVelocity =
        Math.abs(coreVelocity) < 0.35 &&
        Math.abs(body.hipVelocity ?? 0) < 0.35 &&
        Math.abs(horizontalVelocity) < 0.5;
      const nearGround =
        coreLift > -0.02 && coreLift < cfg.riseThresholdRatio;
      if (calmVelocity && nearGround) {
        this.stanceCoreY = lerp(
          this.stanceCoreY,
          body.shoulderY,
          coreLift >= 0 ? cfg.stanceAdapt : cfg.stanceAdapt * 0.5,
        );
      }
      if (calmVelocity && hipLift > -0.03 && hipLift < cfg.riseThresholdRatio) {
        this.stanceHipY = lerp(this.stanceHipY, body.hipY, cfg.stanceAdapt * 0.5);
      }
    }

    const scaleRatio = body.bodyScale / scale;
    // Afastar/aproximar demais da câmera muda a escala do corpo: não é salto.
    const postureBad = scaleRatio > cfg.maxScaleRatio;

    switch (this.phase) {
      case 'STANDING': {
        // Depois de rejeitar um voo longo demais, espera o corpo voltar ao
        // nível de apoio antes de aceitar outra impulsão.
        if (this.awaitingGround) {
          if (coreLift >= cfg.riseThresholdRatio) break;
          this.awaitingGround = false;
        }

        const rising = coreLift > cfg.riseThresholdRatio && !postureBad;
        if (rising) {
          if (this.takeoffStreak === 0) this.takeoffAt = now;
          this.takeoffStreak += 1;
        } else {
          this.takeoffStreak = 0;
          this.takeoffAt = 0;
        }

        if (this.takeoffStreak >= 2) {
          this.phase = 'TAKEOFF';
          this.peakCoreLift = Math.max(coreLift, 0);
          this.peakHipLift = Math.max(hipLift, 0);
          this.peakFootClearance = Math.max(footClearance, 0);
          this.maxScaleRatio = scaleRatio;
          this.postureBreak = postureBad;
          this.lastHorizontalVelocity = horizontalVelocity;
          return {
            ...baseEvent,
            type: 'takeoff',
            phase: this.phase,
          };
        }
        break;
      }

      case 'TAKEOFF': {
        this.phase = 'AIRBORNE';
        this.trackPeak(coreLift, hipLift, footClearance, scaleRatio, postureBad);
        return { ...baseEvent, phase: this.phase };
      }

      case 'AIRBORNE': {
        const airTime = now - this.takeoffAt;
        this.trackPeak(coreLift, hipLift, footClearance, scaleRatio, postureBad);

        if (airTime > cfg.maxAirTimeMs) {
          // Alto/ausente por tempo demais (ex.: pessoa andou para perto da
          // câmera ou o rastreamento derivou): não é salto.
          this.resetCycle();
          this.awaitingGround = true;
          return { ...baseEvent, type: 'rejected', phase: this.phase, reason: 'airtime' };
        }

        // Início da descida: os ombros caíram para perto do nível de apoio.
        const landingCut = clamp(
          this.peakCoreLift * cfg.landingPeakFactor,
          cfg.landingMinRatio,
          cfg.landingMaxRatio,
        );
        if (coreLift < landingCut) {
          if (airTime < cfg.minAirTimeMs) {
            // Contato com o chão cedo demais: ruído, passo ou agachamento.
            this.resetCycle();
            return { ...baseEvent, type: 'rejected', phase: this.phase, reason: 'airtime' };
          }
          this.phase = 'LANDING';
          this.landingAt = now;
          return { ...baseEvent, phase: this.phase };
        }
        break;
      }

      case 'LANDING': {
        if (now - this.landingAt >= cfg.confirmMs * 0.4) {
          this.phase = 'CONFIRMING';
        }
        return { ...baseEvent, phase: this.phase };
      }

      case 'CONFIRMING': {
        const elapsed = now - this.landingAt;

        if (elapsed < cfg.confirmMs) {
          break;
        }

        if (postureBad) {
          this.resetCycle();
          return { ...baseEvent, type: 'rejected', phase: this.phase, reason: 'posture' };
        }

        // No chão: ombros de volta ao nível de apoio (o pouso com pernas
        // abertas costuma ficar um pouco mais baixo que a postura em pé) e
        // sem estar subindo rapidamente. O ângulo dos joelhos não entra aqui.
        const grounded = coreLift < cfg.groundedRatio && coreVelocity > -1.5;
        if (!grounded && elapsed < cfg.landingTimeoutMs) {
          break;
        }

        const airTime = this.landingAt - this.takeoffAt;

        if (!grounded) {
          this.resetCycle();
          return { ...baseEvent, type: 'rejected', phase: this.phase, reason: 'landing' };
        }

        if (
          this.postureBreak ||
          this.maxScaleRatio > cfg.maxScaleRatio ||
          this.peakCoreLift > cfg.maxPeakLift
        ) {
          this.resetCycle();
          return { ...baseEvent, type: 'rejected', phase: this.phase, reason: 'posture' };
        }

        if (this.peakCoreLift < cfg.minPeakLift) {
          this.resetCycle();
          return { ...baseEvent, type: 'rejected', phase: this.phase, reason: 'low' };
        }

        const tooSoon =
          now - this.lastCandidateAt < this.getAdaptiveMinIntervalMs();
        if (tooSoon) {
          this.resetCycle();
          return { ...baseEvent, type: 'rejected', phase: this.phase, reason: 'duplicate' };
        }

        // Qualidade baseada na subida real dos ombros, tempo de voo e
        // confiança do rastreamento. Joelhos não participam da avaliação.
        const heightScore = clamp((this.peakCoreLift - 0.02) / 0.28, 0, 1);
        const hipScore = clamp((this.peakHipLift - 0.012) / 0.2, 0, 1);
        const airScore = clamp((airTime - 40) / 200, 0, 1);
        const horizontalScore = clamp(
          1 - Math.abs(this.lastHorizontalVelocity) / 3.5,
          0.3,
          1,
        );
        const quality = clamp(
          (heightScore * 0.5 +
            hipScore * 0.2 +
            airScore * 0.2 +
            body.confidence * 0.1) *
            horizontalScore,
          0,
          1,
        );

        if (quality < cfg.minQuality) {
          this.resetCycle();
          return { ...baseEvent, type: 'rejected', phase: this.phase, reason: 'quality' };
        }

        const candidate: JumpCandidate = {
          at: now,
          takeoffAt: this.takeoffAt,
          airTimeMs: airTime,
          peakCoreLift: this.peakCoreLift,
          peakHipLift: this.peakHipLift,
          peakFootClearance: this.peakFootClearance,
          quality,
          bodyConfidence: body.confidence,
        };

        if (Number.isFinite(this.lastCandidateAt)) {
          this.recentIntervals.push(now - this.lastCandidateAt);
          if (this.recentIntervals.length > 12) this.recentIntervals.shift();
        }
        this.lastCandidateAt = now;
        this.phase = 'STANDING';
        this.takeoffStreak = 0;
        this.postureBreak = false;
        this.maxScaleRatio = 1;
        this.awaitingGround = false;

        return {
          ...baseEvent,
          type: 'candidate',
          phase: this.phase,
          candidate,
        };
      }
    }

    return { ...baseEvent, phase: this.phase };
  }

  private trackPeak(
    coreLift: number,
    hipLift: number,
    footClearance: number,
    scaleRatio: number,
    postureBad: boolean,
  ): void {
    this.peakCoreLift = Math.max(this.peakCoreLift, coreLift);
    this.peakHipLift = Math.max(this.peakHipLift, hipLift);
    this.peakFootClearance = Math.max(this.peakFootClearance, footClearance);
    this.maxScaleRatio = Math.max(this.maxScaleRatio, scaleRatio);
    this.postureBreak = this.postureBreak || postureBad;
  }

  private tryAutoCalibrate(body: BodyFeatures, now: number): JumpCycleEvent {
    const cfg = this.config;
    const confidence = body.confidence ?? 0;

    if (confidence >= 0.45 && body.framing !== 'too-close') {
      this.autoSamples.push({
        at: now,
        hipY: body.hipY,
        shoulderY: body.shoulderY,
        footY: body.footY,
        bodyScale: body.bodyScale,
      });
    }

    while (
      this.autoSamples.length > 0 &&
      this.autoSamples[0].at < now - cfg.autoWindowMs
    ) {
      this.autoSamples.shift();
    }

    const calibrating: JumpCycleEvent = {
      type: 'none',
      phase: this.phase,
      candidate: null,
      reason: 'calibrating',
      baselineReady: false,
    };

    const window = this.autoSamples;
    const spanMs =
      window.length > 1 ? window[window.length - 1].at - window[0].at : 0;
    if (window.length < 8 || spanMs < cfg.autoMinSpanMs) return calibrating;

    // Em vez de limiares instantâneos de velocidade (que falham com o tremor
    // normal do corpo), exige que a janela recente fique parada: amplitude
    // pequena de ombros, quadril, pés e escala. Movimento oscilante não calibra.
    const quiet =
      span(window.map((sample) => sample.shoulderY)) < cfg.autoShoulderRange &&
      span(window.map((sample) => sample.hipY)) < cfg.autoHipRange &&
      span(window.map((sample) => sample.footY)) < cfg.autoFootRange &&
      span(window.map((sample) => sample.bodyScale)) < cfg.autoScaleRange;
    if (!quiet) return calibrating;

    const baseline: CalibrationBaseline = {
      hipY: mean(window.map((sample) => sample.hipY)),
      shoulderY: mean(window.map((sample) => sample.shoulderY)),
      floorY: mean(window.map((sample) => sample.footY)),
      bodyScale: mean(window.map((sample) => sample.bodyScale)),
      // Joelhos não são usados no salto; o campo fica apenas por compatibilidade.
      kneeAngle: 0,
      capturedAt: now,
      quality: clamp(confidence * 0.8 + 0.2, 0, 1),
    };
    this.setBaseline(baseline);

    return {
      type: 'calibrated',
      phase: this.phase,
      candidate: null,
      reason: null,
      baselineReady: true,
    };
  }
}
