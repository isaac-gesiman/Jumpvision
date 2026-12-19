import type { ArmFeatures, BodyFeatures, CalibrationBaseline } from '../types';
import { clamp, lerp } from '../utils/math';

export type JumpRopePhase = 'POINT_0' | 'POINT_1' | 'POINT_2';

export type JumpRopeStatus =
  | 'standing'
  | 'airborne'
  | 'landing'
  | 'confirmed'
  | 'invalid';

export interface JumpRopeConfig {
  /** Frames consecutivos para confirmar entrada em Ponto 1 (alta velocidade: 1 frame). */
  hysteresisFrames: number;
  /** Intervalo mínimo (ms) entre saltos completos (permite 2 a 3 saltos/s ou mais). */
  minCycleIntervalMs: number;
  /** Tempo máximo (ms) permitido no ar antes de invalidar o ciclo. */
  maxAirTimeMs: number;
  /** Subida mínima vertical (escala de tronco) para sair do solo (Ponto 0 → Ponto 1). */
  riseThresholdRatio: number;
  /** Fração de subida abaixo da qual o corpo retornou ao solo (Ponto 1 → Ponto 2/0). */
  landingThresholdRatio: number;
  /** Fator da largura dos ombros acima do qual as pernas abrem demais (padrão Polichinelo). */
  maxOpenShoulderFactor: number;
  /** Fallback da abertura máxima de pernas (escala de tronco) para não confundir com Polichinelo. */
  maxLegSpreadFallback: number;
  /** Elevação máxima dos punhos acima dos ombros (acima disso é Polichinelo, não Pular Corda). */
  maxArmElevation: number;
  /** Taxa de adaptação lenta da linha de base quando o corpo está parado no solo. */
  stanceAdapt: number;
  /** Variação máxima de escala do tronco em relação à calibração (caminhar para a câmera). */
  maxScaleRatio: number;
}

export const DEFAULT_JUMP_ROPE_CONFIG: JumpRopeConfig = {
  hysteresisFrames: 1,
  minCycleIntervalMs: 140,
  maxAirTimeMs: 800,
  riseThresholdRatio: 0.036,
  landingThresholdRatio: 0.024,
  maxOpenShoulderFactor: 0.98,
  maxLegSpreadFallback: 0.78,
  maxArmElevation: 0.25,
  stanceAdapt: 0.08,
  maxScaleRatio: 1.35,
};

export interface JumpRopeCompleted {
  at: number;
  startedAt: number;
  airTimeMs: number;
  peakCoreLift: number;
  peakHipLift: number;
  peakFootClearance: number;
  quality: number;
}

export interface JumpRopeStepResult {
  phase: JumpRopePhase;
  status: JumpRopeStatus;
  completed: JumpRopeCompleted | null;
  /** Verdadeiro quando o movimento parece Polichinelo (pernas abertas ou braços acima da cabeça). */
  invalidPolichineloLike: boolean;
  /** Verdadeiro quando um salto válido foi descartado por intervalo mínimo (duplicado). */
  duplicateRejected: boolean;
  coreLift: number;
  hipLift: number;
  footClearance: number;
  label: string;
}

/**
 * Máquina de estados biomecânica para reconhecimento de Pular Corda em alta
 * velocidade (2 a 3+ saltos por segundo, ciclos < 500 ms), ignorando a
 * presença ou visibilidade da corda:
 *
 * Ponto 0 (Base / Contato no Solo): corpo ereto, pernas juntas, braços
 *   próximos ao tronco/cintura.
 * Ponto 1 (Impulsão e Pico do Salto): elevação vertical rápida e simultânea
 *   de ombros e quadris (pés saem do chão) mantendo as pernas juntas.
 * Ponto 2 (Aterrissagem e Retorno): descida rápida de volta ao solo,
 *   retornando ao Ponto 0 -> soma +1 salto.
 *
 * Diferenciação: se as pernas abrirem lateralmente ou os braços subirem
 * acima da linha dos ombros/cabeça, marca o ciclo como inválido para evitar
 * confundir Polichinelo com Pular Corda.
 */
export class JumpRopeDetector {
  private readonly config: JumpRopeConfig;
  private baseline: CalibrationBaseline | null = null;
  private stanceShoulderY = 0;
  private stanceHipY = 0;
  private stanceFootY = 0;
  private phase: JumpRopePhase = 'POINT_0';
  private takeoffAt = 0;
  private peakCoreLift = 0;
  private peakHipLift = 0;
  private peakFootClearance = 0;
  private maxSpreadDuringCycle = 0;
  private maxArmElevationDuringCycle = -1;
  private invalidDuringCycle = false;
  private lastCompletedAt = -Infinity;
  private riseStreak = 0;
  private awaitingGround = false;

  constructor(
    baseline: CalibrationBaseline | null = null,
    config: Partial<JumpRopeConfig> = {},
  ) {
    this.config = { ...DEFAULT_JUMP_ROPE_CONFIG, ...config };
    if (baseline) this.setBaseline(baseline);
  }

  getPhase(): JumpRopePhase {
    return this.phase;
  }

  hasBaseline(): boolean {
    return this.baseline !== null;
  }

  setBaseline(baseline: CalibrationBaseline): void {
    this.baseline = { ...baseline };
    this.stanceShoulderY = baseline.shoulderY ?? baseline.hipY - baseline.bodyScale;
    this.stanceHipY = baseline.hipY;
    this.stanceFootY = baseline.floorY;
    this.resetCycle();
  }

  resetBaseline(): void {
    this.baseline = null;
    this.stanceShoulderY = 0;
    this.stanceHipY = 0;
    this.stanceFootY = 0;
    this.resetCycle();
  }

  reset(): void {
    this.resetCycle();
    this.lastCompletedAt = -Infinity;
  }

  resetCycle(): void {
    this.phase = 'POINT_0';
    this.takeoffAt = 0;
    this.peakCoreLift = 0;
    this.peakHipLift = 0;
    this.peakFootClearance = 0;
    this.maxSpreadDuringCycle = 0;
    this.maxArmElevationDuringCycle = -1;
    this.invalidDuringCycle = false;
    this.riseStreak = 0;
    this.awaitingGround = false;
  }

  process(
    body: BodyFeatures,
    arm: ArmFeatures | null,
    now: number,
  ): JumpRopeStepResult {
    const cfg = this.config;
    if (!this.baseline) {
      return {
        phase: 'POINT_0',
        status: 'standing',
        completed: null,
        invalidPolichineloLike: false,
        duplicateRejected: false,
        coreLift: 0,
        hipLift: 0,
        footClearance: 0,
        label: 'Ponto 0 - Solo',
      };
    }

    const scale = Math.max(this.baseline.bodyScale, 0.02);
    const coreLift = (this.stanceShoulderY - body.shoulderY) / scale;
    const hipLift = (this.stanceHipY - body.hipY) / scale;
    const footClearance = (this.stanceFootY - body.footY) / scale;
    // Elevação combinada do corpo: ombros e quadris sobem juntos no salto.
    const bodyLift = Math.max(coreLift, (coreLift + hipLift) / 2);

    const spread = body.ankleSpread ?? body.legSpread ?? 0;
    const openThreshold = body.shoulderWidth
      ? Math.max(cfg.maxLegSpreadFallback * 0.85, body.shoulderWidth * cfg.maxOpenShoulderFactor)
      : cfg.maxLegSpreadFallback;
    const legsTooWide = spread >= openThreshold;

    const armElevation = arm?.elevation ?? -1;
    // Mãos/braços claramente acima dos ombros/cabeça (diferenciação de Polichinelo).
    const armsOverhead = armElevation > cfg.maxArmElevation;
    const scaleBad = body.bodyScale / scale > cfg.maxScaleRatio;

    const polichineloNow = legsTooWide || armsOverhead;

    // Adapta suavemente a postura em pé apenas quando está calmo no Ponto 0.
    if (
      this.phase === 'POINT_0' &&
      this.riseStreak === 0 &&
      !polichineloNow &&
      bodyLift > -0.02 &&
      bodyLift < cfg.riseThresholdRatio * 0.8 &&
      Math.abs(body.hipVelocity ?? 0) < 0.35
    ) {
      this.stanceShoulderY = lerp(this.stanceShoulderY, body.shoulderY, cfg.stanceAdapt);
      this.stanceHipY = lerp(this.stanceHipY, body.hipY, cfg.stanceAdapt * 0.5);
      if (body.feetVisible) {
        this.stanceFootY = lerp(this.stanceFootY, body.footY, cfg.stanceAdapt * 0.5);
      }
    }

    let completed: JumpRopeCompleted | null = null;
    let duplicateRejected = false;
    let status: JumpRopeStatus = 'standing';

    switch (this.phase) {
      case 'POINT_0': {
        if (this.awaitingGround) {
          if (bodyLift <= cfg.landingThresholdRatio) {
            this.awaitingGround = false;
          } else {
            status = 'invalid';
            break;
          }
        }
        if (bodyLift >= cfg.riseThresholdRatio && !scaleBad) {
          this.riseStreak += 1;
          if (this.riseStreak >= cfg.hysteresisFrames) {
            this.phase = 'POINT_1';
            this.takeoffAt = now;
            this.peakCoreLift = Math.max(coreLift, 0);
            this.peakHipLift = Math.max(hipLift, 0);
            this.peakFootClearance = Math.max(footClearance, 0);
            this.maxSpreadDuringCycle = spread;
            this.maxArmElevationDuringCycle = armElevation;
            this.invalidDuringCycle = polichineloNow;
            status = polichineloNow ? 'invalid' : 'airborne';
          }
        } else {
          this.riseStreak = 0;
          status = polichineloNow ? 'invalid' : 'standing';
        }
        break;
      }

      case 'POINT_1': {
        const airTime = now - this.takeoffAt;
        this.peakCoreLift = Math.max(this.peakCoreLift, coreLift);
        this.peakHipLift = Math.max(this.peakHipLift, hipLift);
        this.peakFootClearance = Math.max(this.peakFootClearance, footClearance);
        this.maxSpreadDuringCycle = Math.max(this.maxSpreadDuringCycle, spread);
        this.maxArmElevationDuringCycle = Math.max(
          this.maxArmElevationDuringCycle,
          armElevation,
        );
        if (polichineloNow || scaleBad) {
          this.invalidDuringCycle = true;
        }

        if (airTime > cfg.maxAirTimeMs) {
          this.resetCycle();
          this.awaitingGround = true;
          status = 'invalid';
          break;
        }

        if (bodyLift <= cfg.landingThresholdRatio) {
          // Ponto 2 (Aterrissagem e retorno ao Ponto 0).
          this.phase = 'POINT_2';
          status = this.invalidDuringCycle ? 'invalid' : 'landing';

          const tooSoon = now - this.lastCompletedAt < cfg.minCycleIntervalMs;
          const validPeak = Math.max(this.peakCoreLift, this.peakHipLift) >= cfg.riseThresholdRatio;

          if (!this.invalidDuringCycle && validPeak && airTime >= 70) {
            if (tooSoon) {
              duplicateRejected = true;
            } else {
              const heightScore = clamp((this.peakCoreLift - 0.02) / 0.28, 0, 1);
              const hipScore = clamp((this.peakHipLift - 0.012) / 0.2, 0, 1);
              const airScore = clamp((airTime - 30) / 200, 0, 1);
              const quality = clamp(
                heightScore * 0.45 + hipScore * 0.25 + airScore * 0.2 + body.confidence * 0.1,
                0.2,
                1,
              );
              completed = {
                at: now,
                startedAt: this.takeoffAt,
                airTimeMs: airTime,
                peakCoreLift: this.peakCoreLift,
                peakHipLift: this.peakHipLift,
                peakFootClearance: this.peakFootClearance,
                quality,
              };
              this.lastCompletedAt = now;
              status = 'confirmed';
            }
          }

          // Retorno imediato ao Ponto 0 para suportar alta frequência (2–3+ saltos/s).
          this.resetCycle();
        } else {
          status = this.invalidDuringCycle ? 'invalid' : 'airborne';
        }
        break;
      }

      case 'POINT_2': {
        this.resetCycle();
        status = 'standing';
        break;
      }
    }

    const label =
      this.phase === 'POINT_1'
        ? 'Ponto 1 - No ar'
        : status === 'landing'
          ? 'Ponto 2 - Aterrissagem'
          : 'Ponto 0 - Solo';

    return {
      phase: this.phase,
      status,
      completed,
      invalidPolichineloLike: this.invalidDuringCycle || polichineloNow,
      duplicateRejected,
      coreLift,
      hipLift,
      footClearance,
      label,
    };
  }
}
