import { createId } from '../utils/id';
import { clamp, mean, standardDeviation } from '../utils/math';
import type {
  ArmFeatures,
  BodyFeatures,
  CalibrationBaseline,
  ClassificationResult,
  ConfirmedJump,
  ExerciseMode,
  FramingStatus,
  RecognitionState,
  TrackingQuality,
} from '../types';
import { JumpCycleDetector, type JumpDetectorConfig } from './jump-counter';
import {
  JumpRopeDetector,
  type JumpRopePhase,
} from './jump-rope-detector';
import { LegAnalyzer, MIN_LEG_OPENING_RANGE } from './leg-analyzer';
import {
  PolichineloDetector,
  type PolichineloPhase,
} from './polichinelo-detector';

export type RopeEvidence = 'unavailable' | 'detected' | 'not-detected';

export interface ClassifierInput {
  body: BodyFeatures | null;
  arm: ArmFeatures | null;
  now: number;
  ropeEvidence?: RopeEvidence;
}

const BODY_LOSS_GRACE_MS = 120;

/**
 * Combina a lógica biomecânica temporal com a modalidade escolhida.
 *
 * Pula Corda: segue a máquina de estados Ponto 0 (Base / Solo) -> Ponto 1
 * (Impulsão e Pico: subida simultânea de ombros/quadris com pernas juntas e
 * braços abaixo da cabeça) -> Ponto 2 (Aterrissagem / retorno ao Ponto 0),
 * ignorando a presença ou visibilidade da corda e permitindo ciclos < 500 ms.
 *
 * Polichinelo: segue a máquina de estados sequencial
 * Ponto 0 (Neutra) -> Ponto 1 (Impulso) -> Ponto 2 (Abertura máxima: pernas
 * bem afastadas + braços acima dos ombros) -> (Ponto 3: Retorno) -> Ponto 4
 * (Fechamento: retorno à postura do Ponto 0), somando +1 repetição no Ponto 4
 * e permitindo ciclos rápidos (< 500 ms).
 */
export class MovementClassifier {
  readonly mode: ExerciseMode;
  private readonly detector: JumpCycleDetector;
  private readonly jumpRope: JumpRopeDetector;
  private readonly legAnalyzer = new LegAnalyzer();
  private readonly polichinelo = new PolichineloDetector();
  private confirmedTimestamps: number[] = [];
  private lastConfirmedAt = -Infinity;
  private lastJumpQuality = 0;
  private lastAmplitudeScore = 0;
  private cadence = 0;
  private regularity = 0;
  private armRejectedStreak = 0;
  private legRejectedStreak = 0;
  private recognized: RecognitionState = 'PREPARING';
  private lastMessage: string | null = null;
  private lastBodyAt = -Infinity;

  constructor(
    mode: ExerciseMode,
    baseline: CalibrationBaseline | null,
    config: Partial<JumpDetectorConfig> = {},
  ) {
    this.mode = mode;
    this.detector = new JumpCycleDetector(baseline, config);
    this.jumpRope = new JumpRopeDetector(baseline, {
      minCycleIntervalMs: config.hardMinIntervalMs ?? 140,
      maxAirTimeMs: config.maxAirTimeMs ?? 800,
    });
  }

  getDetector(): JumpCycleDetector {
    return this.detector;
  }

  getJumpRopePhase(): JumpRopePhase {
    return this.jumpRope.getPhase();
  }

  setBaseline(baseline: CalibrationBaseline): void {
    this.detector.setBaseline(baseline);
    this.jumpRope.setBaseline(baseline);
  }

  resetBaseline(): void {
    this.detector.resetBaseline();
    this.jumpRope.resetBaseline();
  }

  getPolichineloPhase(): PolichineloPhase {
    return this.polichinelo.getPhase();
  }

  resetCycle(): void {
    this.detector.resetCycle();
    this.jumpRope.resetCycle();
    this.legAnalyzer.reset();
    this.polichinelo.reset();
    this.armRejectedStreak = 0;
    this.legRejectedStreak = 0;
  }

  resetSession(): void {
    this.detector.resetBaseline();
    this.detector.resetCycle();
    this.jumpRope.resetBaseline();
    this.jumpRope.reset();
    this.legAnalyzer.reset();
    this.polichinelo.reset();
    this.confirmedTimestamps = [];
    this.lastConfirmedAt = -Infinity;
    this.cadence = 0;
    this.regularity = 0;
    this.armRejectedStreak = 0;
    this.legRejectedStreak = 0;
    this.recognized = 'PREPARING';
    this.lastMessage = null;
    this.lastBodyAt = -Infinity;
  }

  getCadence(): number {
    return this.cadence;
  }

  getRegularity(): number {
    return this.regularity;
  }

  getConfirmedCount(): number {
    return this.confirmedTimestamps.length;
  }

  process(input: ClassifierInput): ClassificationResult {
    const { body, arm, now } = input;
    const preparation = this.emptyResult(now);

    if (!body) {
      // Um frame perdido no meio de um pulo rápido não deve apagar o ciclo;
      // só reinicia depois de uma perda persistente.
      if (now - this.lastBodyAt > BODY_LOSS_GRACE_MS || now < this.lastBodyAt) {
        this.detector.resetCycle();
      }
      return {
        ...preparation,
        recognitionState: 'OUT_OF_FRAME',
        trackingQuality: 'lost',
        trackingReliable: false,
        message: 'Enquadre o corpo inteiro',
        cadence: this.getEffectiveCadence(now),
        regularity: this.regularity,
      };
    }

    this.lastBodyAt = now;
    const trackingQuality = evaluateTrackingQuality(body);
    const trackingReliable = evaluateTrackingReliability(body);
    const legFeatures = this.legAnalyzer.add(body.legSpread ?? null, now);
    const event = this.detector.process(body, now);
    const baselineReady = event.baselineReady;

    if (!trackingReliable) {
      const message =
        body.framing === 'too-close'
          ? 'Afaste-se um pouco da câmera'
          : body.framing === 'too-far'
            ? 'Aproxime-se da câmera'
            : 'Enquadre o corpo inteiro';
      this.recognized = 'OUT_OF_FRAME';
      return {
        ...preparation,
        recognitionState: 'OUT_OF_FRAME',
        trackingQuality,
        trackingReliable: false,
        fullBodyVisible: body.fullBodyVisible,
        baselineReady,
        framing: body.framing,
        message,
        cadence: this.getEffectiveCadence(now),
        regularity: this.regularity,
        armScore: arm?.score ?? 0,
        body,
      };
    }

    if (!baselineReady) {
      this.recognized = 'PREPARING';
      return {
        ...preparation,
        recognitionState: 'PREPARING',
        trackingQuality,
        trackingReliable: true,
        fullBodyVisible: body.fullBodyVisible,
        baselineReady: false,
        framing: body.framing,
        message: 'Fique em pé por um instante para calibrar',
        cadence: 0,
        regularity: 0,
        armScore: arm?.score ?? 0,
        body,
      };
    }

    if (event.type === 'takeoff') {
      this.recognized = 'AIRBORNE';
    }

    if (this.mode === 'shadow-rope') {
      const armFeatures = arm ?? emptyArm(now);
      const poli = this.polichinelo.process(body, arm, now);

      if (poli.completed) {
        this.armRejectedStreak = 0;
        this.legRejectedStreak = 0;
        const armPeakScore = Math.max(armFeatures.peakScore, armFeatures.score);
        const syncScore = clamp(
          poli.completed.quality * 0.65 +
            Math.min(legFeatures.score, 1) * 0.2 +
            Math.min(armPeakScore, 1) * 0.15,
          0,
          1,
        );
        const confirmed: ConfirmedJump = {
          id: createId('jump'),
          at: poli.completed.at,
          takeoffAt: poli.completed.startedAt,
          airTimeMs: poli.completed.cycleMs,
          peakCoreLift: poli.completed.peakLift,
          peakHipLift: poli.completed.peakLift,
          peakFootClearance: poli.completed.peakLift,
          quality: poli.completed.quality,
          armScore: Math.max(armPeakScore, clamp((poli.completed.peakElevation + 0.1) / 0.8, 0, 1)),
          syncScore,
        };
        return this.confirmJump(
          confirmed,
          preparation,
          now,
          trackingQuality,
          confirmed.armScore,
          syncScore,
          body,
        );
      }

      if (
        event.type === 'candidate' &&
        event.candidate &&
        poli.phase !== 'POINT_2' &&
        poli.phase !== 'POINT_3'
      ) {
        const legEvidenceOk = legFeatures.range >= MIN_LEG_OPENING_RANGE;
        const peakArmOverhead = (armFeatures.peakElevation ?? -1) >= -0.05;

        // Prevenção de falso positivo: se os pés sobem e descem sem abrir as
        // pernas e sem elevar os braços acima dos ombros, trata como Pular
        // Corda (não como Polichinelo incompleto).
        if (poli.looksLikeJumpRope && !legEvidenceOk && !peakArmOverhead) {
          this.armRejectedStreak = 0;
          this.legRejectedStreak = 0;
          this.recognized = 'STANDING';
          this.lastMessage = null;
        } else if (!legEvidenceOk && peakArmOverhead) {
          this.legRejectedStreak += 1;
          this.armRejectedStreak = 0;
          this.recognized = 'POSSIBLE_ERROR';
          const message =
            this.legRejectedStreak >= 2
              ? 'Abra e feche as pernas no ritmo do salto'
              : null;
          this.lastMessage = message;
          return {
            ...preparation,
            recognitionState: 'POSSIBLE_ERROR',
            jumpPhase: this.detector.getPhase(),
            trackingQuality,
            trackingReliable: true,
            fullBodyVisible: true,
            baselineReady: true,
            rejectedJump: 'leg-evidence',
            cadence: this.getEffectiveCadence(now),
            regularity: this.regularity,
            armScore: armFeatures.score,
            syncScore: 0,
            quality: event.candidate.quality,
            framing: body.framing,
            message,
            body,
          };
        } else if (legEvidenceOk && !peakArmOverhead) {
          this.armRejectedStreak += 1;
          this.legRejectedStreak = 0;
          this.recognized = 'POSSIBLE_ERROR';
          const message =
            this.armRejectedStreak >= 2
              ? 'Eleve os braços acima dos ombros no polichinelo'
              : null;
          this.lastMessage = message;
          return {
            ...preparation,
            recognitionState: 'POSSIBLE_ERROR',
            jumpPhase: this.detector.getPhase(),
            trackingQuality,
            trackingReliable: true,
            fullBodyVisible: true,
            baselineReady: true,
            rejectedJump: 'arm-evidence',
            cadence: this.getEffectiveCadence(now),
            regularity: this.regularity,
            armScore: armFeatures.score,
            syncScore: 0,
            quality: event.candidate.quality,
            framing: body.framing,
            message,
            body,
          };
        }
      }
    } else {
      const detectorBaseline = this.detector.getBaseline();
      if (!this.jumpRope.hasBaseline() && detectorBaseline) {
        this.jumpRope.setBaseline(detectorBaseline);
      }

      const armFeatures = arm ?? emptyArm(now);
      const armPeakScore = Math.max(armFeatures.peakScore, armFeatures.score);
      const jr = this.jumpRope.process(body, arm, now);

      if (jr.completed) {
        this.armRejectedStreak = 0;
        this.legRejectedStreak = 0;
        const syncScore = clamp(
          0.5 + jr.completed.quality * 0.25 + this.regularity * 0.25,
          0,
          1,
        );
        const confirmed: ConfirmedJump = {
          id: createId('jump'),
          at: jr.completed.at,
          takeoffAt: jr.completed.startedAt,
          airTimeMs: jr.completed.airTimeMs,
          peakCoreLift: jr.completed.peakCoreLift,
          peakHipLift: jr.completed.peakHipLift,
          peakFootClearance: jr.completed.peakFootClearance,
          quality: jr.completed.quality,
          armScore: armPeakScore,
          syncScore,
        };
        return this.confirmJump(
          confirmed,
          preparation,
          now,
          trackingQuality,
          armPeakScore,
          syncScore,
          body,
        );
      }

      if (jr.duplicateRejected) {
        return {
          ...preparation,
          recognitionState: 'JUMPING',
          jumpPhase: this.detector.getPhase(),
          trackingQuality,
          trackingReliable: true,
          fullBodyVisible: true,
          baselineReady: true,
          rejectedJump: 'duplicate',
          cadence: this.getEffectiveCadence(now),
          regularity: this.regularity,
          armScore: armFeatures.score,
          syncScore: 0,
          quality: 0,
          framing: body.framing,
          message: null,
          body,
        };
      }

      if (jr.invalidPolichineloLike && event.type === 'candidate') {
        this.recognized = 'POSSIBLE_ERROR';
        this.lastMessage =
          'Movimento inválido: mantenha as pernas juntas e os braços junto ao corpo';
        return {
          ...preparation,
          recognitionState: 'POSSIBLE_ERROR',
          jumpPhase: this.detector.getPhase(),
          trackingQuality,
          trackingReliable: true,
          fullBodyVisible: true,
          baselineReady: true,
          rejectedJump: 'leg-evidence',
          cadence: this.getEffectiveCadence(now),
          regularity: this.regularity,
          armScore: armFeatures.score,
          syncScore: 0,
          quality: 0,
          framing: body.framing,
          message: this.lastMessage,
          body,
        };
      }
    }

    const sinceLast = now - this.lastConfirmedAt;
    const airborne =
      this.detector.getPhase() !== 'STANDING' || event.type === 'rejected';

    let recognitionState: RecognitionState = this.recognized;
    let message: string | null = null;

    if (airborne) {
      recognitionState =
        this.detector.getPhase() === 'CONFIRMING' || this.detector.getPhase() === 'LANDING'
          ? 'LANDING'
          : 'AIRBORNE';
    } else if (this.lastConfirmedAt > 0 && sinceLast < 1400) {
      recognitionState = 'JUMPING';
    } else if (sinceLast < 3600 || this.lastConfirmedAt < 0) {
      recognitionState = 'STANDING';
    } else {
      recognitionState = 'RESTING';
    }

    const armOnly =
      this.mode === 'shadow-rope' &&
      (arm?.score ?? 0) > 0.48 &&
      ((arm?.circularity ?? 0) > 0.35 || (arm?.opening ?? 0) > 0.35) &&
      sinceLast > 1200;

    if (armOnly) {
      recognitionState = 'POSSIBLE_ERROR';
      message = 'Falta o salto para confirmar';
    } else if (
      this.confirmedTimestamps.length >= 3 &&
      this.regularity > 0 &&
      this.regularity < 0.22 &&
      sinceLast < 4000
    ) {
      recognitionState = 'IRREGULAR_MOVEMENT';
      message = 'Tente manter um ritmo constante';
    }

    if (event.type === 'rejected' && event.reason === 'tracking') {
      recognitionState = 'OUT_OF_FRAME';
      message = 'Rastreamento instável';
    }

    this.recognized = recognitionState;
    this.lastMessage = message;

    return {
      ...preparation,
      recognitionState,
      jumpPhase: this.detector.getPhase(),
      trackingQuality,
      trackingReliable: true,
      fullBodyVisible: true,
      baselineReady: true,
      isAirborne: airborne,
      rejectedJump:
        event.type === 'rejected' && event.reason === 'duplicate'
          ? 'duplicate'
          : null,
      cadence: this.getEffectiveCadence(now),
      regularity: this.regularity,
      armScore: arm?.score ?? 0,
      quality: this.lastJumpQuality,
      framing: body.framing,
      message,
      body,
    };
  }

  private confirmJump(
    confirmed: ConfirmedJump,
    preparation: ClassificationResult,
    now: number,
    trackingQuality: TrackingQuality,
    armScore: number,
    syncScore: number,
    body: BodyFeatures,
  ): ClassificationResult {
    this.registerConfirmedJump(confirmed);
    this.recognized = 'JUMPING';
    this.lastMessage = null;

    return {
      ...preparation,
      recognitionState: 'JUMPING',
      jumpPhase: this.detector.getPhase(),
      trackingQuality,
      trackingReliable: true,
      fullBodyVisible: true,
      baselineReady: true,
      confirmedJump: confirmed,
      cadence: this.getEffectiveCadence(now),
      regularity: this.regularity,
      armScore,
      syncScore,
      amplitudeScore: clearanceAmplitude(confirmed.peakCoreLift),
      quality: confirmed.quality,
      framing: body.framing,
      message: null,
      body,
    };
  }

  private registerConfirmedJump(jump: ConfirmedJump): void {
    this.confirmedTimestamps.push(jump.at);
    if (this.confirmedTimestamps.length > 24) this.confirmedTimestamps.shift();
    this.lastConfirmedAt = jump.at;
    this.lastJumpQuality = jump.quality;
    this.lastAmplitudeScore = clearanceAmplitude(jump.peakCoreLift);

    const recent = this.confirmedTimestamps.slice(-9);
    if (recent.length >= 3) {
      const intervals: number[] = [];
      for (let i = 1; i < recent.length; i += 1) {
        intervals.push(recent[i] - recent[i - 1]);
      }
      const avgInterval = mean(intervals);
      const sd = standardDeviation(intervals);
      const cv = avgInterval > 0 ? sd / avgInterval : 1;
      this.cadence = clamp(60000 / Math.max(avgInterval, 120), 0, 260);
      this.regularity = clamp(1 - cv / 0.42, 0, 1);
    }
  }

  private getEffectiveCadence(now: number): number {
    if (this.lastConfirmedAt < 0) return 0;
    const elapsed = now - this.lastConfirmedAt;
    if (elapsed <= 1800) return this.cadence;
    const decay = clamp(1 - (elapsed - 1800) / 2600, 0, 1);
    return this.cadence * decay;
  }

  getLastAmplitudeScore(): number {
    return this.lastAmplitudeScore;
  }

  getLastConfirmedAt(): number {
    return this.lastConfirmedAt;
  }

  private emptyResult(now: number): ClassificationResult {
    return {
      timestamp: now,
      recognitionState: 'PREPARING',
      jumpPhase: this.detector.getPhase(),
      trackingQuality: 'poor',
      trackingReliable: false,
      fullBodyVisible: false,
      baselineReady: this.detector.hasBaseline(),
      isAirborne: false,
      confirmedJump: null,
      rejectedJump: null,
      cadence: this.getEffectiveCadence(now),
      regularity: this.regularity,
      armScore: 0,
      syncScore: 0,
      amplitudeScore: this.lastAmplitudeScore,
      quality: 0,
      framing: 'partial',
      message: null,
      body: null,
    };
  }
}

function clearanceAmplitude(peakCoreLift: number): number {
  return clamp((peakCoreLift - 0.02) / 0.3, 0, 1);
}

function hasEssentialBody(body: BodyFeatures): boolean {
  return body.essentialVisible ?? (body.fullBodyVisible && body.feetVisible);
}

function evaluateTrackingReliability(body: BodyFeatures): boolean {
  if (!hasEssentialBody(body)) return false;
  if (body.confidence < 0.42) return false;
  if (body.brightness > 0 && body.brightness < 0.09) return false;
  if (body.framing === 'too-close' || body.framing === 'too-far') return false;
  // Enquadramento "partial" só bloqueia quando o corpo essencial (quadril,
  // joelhos e tornozelos) não está visível — ex.: cabeça/pés cortados por um
  // instante durante um salto rápido continuam contando.
  if (body.framing === 'partial' && !body.essentialVisible) return false;
  return true;
}

function evaluateTrackingQuality(body: BodyFeatures): TrackingQuality {
  if (!body.fullBodyVisible) {
    if (body.essentialVisible) return body.confidence > 0.58 ? 'fair' : 'poor';
    return body.confidence > 0.3 ? 'poor' : 'lost';
  }
  if (!body.feetVisible || !body.headVisible) return 'fair';
  if (body.framing === 'too-close' || body.framing === 'too-far') return 'fair';
  if (body.brightness > 0 && body.brightness < 0.1) return 'poor';
  if (body.confidence >= 0.68) return 'good';
  if (body.confidence >= 0.52) return 'fair';
  return 'poor';
}

function emptyArm(now: number): ArmFeatures {
  return {
    timestamp: now,
    activity: 0,
    circularity: 0,
    opening: 0,
    symmetry: 0,
    handPresence: 0,
    score: 0,
    peakScore: 0,
    leftAmplitude: 0,
    rightAmplitude: 0,
    directionConsistency: 0,
    windowMs: 0,
  };
}

export function isFramingBlocked(framing: FramingStatus): boolean {
  return framing === 'too-close' || framing === 'too-far' || framing === 'partial';
}
