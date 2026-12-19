import type { ArmFeatures, BodyFeatures } from '../types';
import { clamp } from '../utils/math';

export type PolichineloPhase =
  | 'POINT_0'
  | 'POINT_1'
  | 'POINT_2'
  | 'POINT_3'
  | 'POINT_4';

export interface PolichineloConfig {
  /** Frames consecutivos exigidos para confirmar uma transição de estado. */
  hysteresisFrames: number;
  /** Intervalo mínimo (ms) entre duas repetições completas — sem cooldown longo. */
  minCycleIntervalMs: number;
  /** Tempo máximo (ms) permitido para completar um ciclo a partir do Ponto 1/2. */
  maxCycleMs: number;
  /** Fator da largura dos quadris para considerar pernas juntas (Ponto 0 / 4). */
  closedHipFactor: number;
  /** Fallback da distância dos tornozelos para pernas juntas (escala de tronco). */
  closedSpreadFallback: number;
  /** Fator da largura dos ombros para considerar pernas bem afastadas (Ponto 2). */
  openShoulderFactor: number;
  /** Fallback da distância dos tornozelos para pernas abertas (escala de tronco). */
  openSpreadFallback: number;
  /** Elevação mínima dos punhos (em escala de tronco acima dos ombros) para Ponto 2. */
  armOverheadMin: number;
  /** Elevação máxima dos punhos (em escala de tronco acima dos ombros) para Ponto 0 / 4. */
  armDownMax: number;
  /** Subida mínima vertical (em escala de tronco) para identificar impulso. */
  impulseLiftRatio: number;
  /** Variação mínima de abertura em relação ao Ponto 0 para detectar início de separação. */
  openingDeltaRatio: number;
}

export const DEFAULT_POLICHINELO_CONFIG: PolichineloConfig = {
  hysteresisFrames: 1,
  minCycleIntervalMs: 120,
  maxCycleMs: 3200,
  closedHipFactor: 1.35,
  closedSpreadFallback: 0.56,
  openShoulderFactor: 0.92,
  openSpreadFallback: 0.72,
  armOverheadMin: -0.05,
  armDownMax: -0.35,
  impulseLiftRatio: 0.02,
  openingDeltaRatio: 0.08,
};

export interface PolichineloCompleted {
  at: number;
  startedAt: number;
  peakAt: number;
  cycleMs: number;
  peakLift: number;
  peakSpread: number;
  peakElevation: number;
  quality: number;
}

export interface PolichineloStepResult {
  phase: PolichineloPhase;
  completed: PolichineloCompleted | null;
  reachedPeak: boolean;
  /**
   * Verdadeiro quando o corpo está com pernas juntas e braços abaixo da linha
   * dos ombros (padrão de Pular Corda, não Polichinelo).
   */
  looksLikeJumpRope: boolean;
  spread: number;
  elevation: number;
  legsClosed: boolean;
  legsOpen: boolean;
  armsOverhead: boolean;
  armsDown: boolean;
}

/**
 * Máquina de estados sequencial para detecção de Polichinelo em alta velocidade:
 *
 * Ponto 0 (Neutra): pernas juntas, braços abaixados junto ao corpo.
 * Ponto 1 (Impulso inicial): leve salto vertical, braços abrindo e pernas separando.
 * Ponto 2 (Pico / Abertura máxima): pernas bem afastadas (> largura dos ombros)
 *   e braços elevados acima da linha dos ombros/cabeça.
 * Ponto 3 (Transição de retorno, opcional): impulso com braços descendo e pernas fechando.
 * Ponto 4 (Fechamento): retorno ao Ponto 0 -> soma +1 Polichinelo e reseta para Ponto 0.
 *
 * Permite ciclos rápidos (< 500 ms) com histerese curta (1–2 frames) e sem
 * cooldown longo entre repetições.
 */
export class PolichineloDetector {
  private readonly config: PolichineloConfig;
  private phase: PolichineloPhase = 'POINT_0';
  private cycleStartedAt = 0;
  private peakAt = 0;
  private baselineSpread: number | null = null;
  private baselineShoulderY: number | null = null;
  private baselineFootY: number | null = null;
  private peakLift = 0;
  private peakSpread = 0;
  private peakElevation = -1;
  private lastCompletedAt = -Infinity;
  private pendingPhase: PolichineloPhase | null = null;
  private pendingFrames = 0;

  constructor(config: Partial<PolichineloConfig> = {}) {
    this.config = { ...DEFAULT_POLICHINELO_CONFIG, ...config };
  }

  getPhase(): PolichineloPhase {
    return this.phase;
  }

  getLastCompletedAt(): number {
    return this.lastCompletedAt;
  }

  reset(): void {
    this.phase = 'POINT_0';
    this.cycleStartedAt = 0;
    this.peakAt = 0;
    this.baselineSpread = null;
    this.baselineShoulderY = null;
    this.baselineFootY = null;
    this.peakLift = 0;
    this.peakSpread = 0;
    this.peakElevation = -1;
    this.lastCompletedAt = -Infinity;
    this.pendingPhase = null;
    this.pendingFrames = 0;
  }

  process(
    body: BodyFeatures,
    arm: ArmFeatures | null,
    now: number,
  ): PolichineloStepResult {
    const cfg = this.config;
    const spread = body.ankleSpread ?? body.legSpread ?? 0;
    const elevation = arm?.elevation ?? -1;
    const scale = Math.max(body.bodyScale, 0.02);

    const closedThreshold = body.hipWidth
      ? Math.max(cfg.closedSpreadFallback * 0.75, body.hipWidth * cfg.closedHipFactor)
      : cfg.closedSpreadFallback;
    const openThreshold = body.shoulderWidth
      ? Math.max(cfg.openSpreadFallback * 0.8, body.shoulderWidth * cfg.openShoulderFactor)
      : cfg.openSpreadFallback;

    const legsClosed = spread <= closedThreshold;
    const legsOpen = spread >= openThreshold;
    const armsOverhead =
      (arm?.armsOverhead ?? false) || elevation >= cfg.armOverheadMin;
    const armsDown = (arm?.armsDown ?? false) || elevation <= cfg.armDownMax;

    // Atualiza referência neutra (nível do solo e abertura base) quando está em Ponto 0.
    if (this.phase === 'POINT_0' && legsClosed && armsDown) {
      this.baselineSpread =
        this.baselineSpread === null ? spread : this.baselineSpread * 0.8 + spread * 0.2;
      this.baselineShoulderY =
        this.baselineShoulderY === null
          ? body.shoulderY
          : this.baselineShoulderY * 0.85 + body.shoulderY * 0.15;
      this.baselineFootY =
        this.baselineFootY === null
          ? body.footY
          : this.baselineFootY * 0.85 + body.footY * 0.15;
    }

    const shoulderLift =
      this.baselineShoulderY !== null ? (this.baselineShoulderY - body.shoulderY) / scale : 0;
    const footLift =
      this.baselineFootY !== null ? (this.baselineFootY - body.footY) / scale : 0;
    const lift = Math.max(shoulderLift, footLift, 0);

    const restSpread = this.baselineSpread ?? closedThreshold * 0.8;
    const legsSeparating = spread >= restSpread + cfg.openingDeltaRatio || !legsClosed;
    const armsRising = elevation > cfg.armDownMax + 0.12 || !armsDown;
    const hasImpulse = lift >= cfg.impulseLiftRatio;

    const looksLikeJumpRope = legsClosed && !armsOverhead;

    // Timeout de segurança caso o usuário abandone o movimento no meio.
    if (
      this.phase !== 'POINT_0' &&
      this.cycleStartedAt > 0 &&
      now - this.cycleStartedAt > cfg.maxCycleMs
    ) {
      this.resetCycle();
    }

    const confirmTransition = (target: PolichineloPhase): boolean => {
      if (this.pendingPhase === target) {
        this.pendingFrames += 1;
      } else {
        this.pendingPhase = target;
        this.pendingFrames = 1;
      }
      if (this.pendingFrames >= cfg.hysteresisFrames) {
        this.phase = target;
        this.pendingPhase = null;
        this.pendingFrames = 0;
        return true;
      }
      return false;
    };

    const clearPending = () => {
      this.pendingPhase = null;
      this.pendingFrames = 0;
    };

    let completed: PolichineloCompleted | null = null;
    let reachedPeak = false;

    switch (this.phase) {
      case 'POINT_0': {
        // Ponto 0 -> Ponto 2 direto em vídeos de 30 FPS muito rápidos (ciclo < 400 ms)
        // quando o frame intermediário (Ponto 1) cai entre duas capturas.
        if (legsOpen && armsOverhead) {
          if (confirmTransition('POINT_2')) {
            this.cycleStartedAt = now;
            this.peakAt = now;
            this.peakLift = lift;
            this.peakSpread = spread;
            this.peakElevation = elevation;
            reachedPeak = true;
          }
        } else if (hasImpulse && (legsSeparating || armsRising)) {
          if (confirmTransition('POINT_1')) {
            this.cycleStartedAt = now;
            this.peakLift = lift;
            this.peakSpread = spread;
            this.peakElevation = elevation;
          }
        } else {
          clearPending();
        }
        break;
      }

      case 'POINT_1': {
        this.trackPeak(lift, spread, elevation);
        if (legsOpen && armsOverhead) {
          if (confirmTransition('POINT_2')) {
            this.peakAt = now;
            reachedPeak = true;
          }
        } else if (legsClosed && armsDown && lift < cfg.impulseLiftRatio) {
          // Voltou à posição neutra sem abrir braços/pernas (ex.: Pular Corda):
          // reseta sem contar e sem marcar como Polichinelo incompleto.
          this.resetCycle();
        } else {
          clearPending();
        }
        break;
      }

      case 'POINT_2': {
        this.trackPeak(lift, spread, elevation);
        if (legsClosed && armsDown) {
          // Ponto 2 -> Ponto 4 direto (Ponto 3 é opcional na contagem visual).
          if (confirmTransition('POINT_4')) {
            completed = this.finishCycle(now);
          }
        } else if (!armsOverhead && !legsOpen) {
          // Ponto 3: braços descendo e pernas fechando simultaneamente.
          confirmTransition('POINT_3');
        } else if (hasImpulse && (!armsOverhead || !legsOpen)) {
          confirmTransition('POINT_3');
        } else {
          clearPending();
        }
        break;
      }

      case 'POINT_3': {
        this.trackPeak(lift, spread, elevation);
        if (legsClosed && armsDown) {
          if (confirmTransition('POINT_4')) {
            completed = this.finishCycle(now);
          }
        } else if (legsOpen && armsOverhead) {
          // Ainda está na abertura (ruído de um frame no pico).
          confirmTransition('POINT_2');
        } else {
          clearPending();
        }
        break;
      }

      case 'POINT_4': {
        // Estado transitório instantâneo: volta imediatamente para Ponto 0.
        this.resetCycle();
        break;
      }
    }

    return {
      phase: this.phase,
      completed,
      reachedPeak,
      looksLikeJumpRope,
      spread,
      elevation,
      legsClosed,
      legsOpen,
      armsOverhead,
      armsDown,
    };
  }

  private trackPeak(lift: number, spread: number, elevation: number): void {
    this.peakLift = Math.max(this.peakLift, lift);
    this.peakSpread = Math.max(this.peakSpread, spread);
    this.peakElevation = Math.max(this.peakElevation, elevation);
  }

  private finishCycle(now: number): PolichineloCompleted | null {
    const cycleMs = Math.max(0, now - this.cycleStartedAt);
    const tooSoon = now - this.lastCompletedAt < this.config.minCycleIntervalMs;

    const spreadScore = clamp((this.peakSpread - 0.5) / 0.6, 0, 1);
    const armScore = clamp((this.peakElevation + 0.1) / 0.8, 0, 1);
    const liftScore = clamp(this.peakLift / 0.2, 0.3, 1);
    const quality = clamp(spreadScore * 0.4 + armScore * 0.4 + liftScore * 0.2, 0.2, 1);

    const completed: PolichineloCompleted | null = tooSoon
      ? null
      : {
          at: now,
          startedAt: this.cycleStartedAt,
          peakAt: this.peakAt || now,
          cycleMs,
          peakLift: this.peakLift,
          peakSpread: this.peakSpread,
          peakElevation: this.peakElevation,
          quality,
        };

    if (completed) {
      this.lastCompletedAt = now;
    }

    // Reseta imediatamente para Ponto 0 para aceitar o próximo ciclo sem cooldown longo.
    this.resetCycle();
    return completed;
  }

  private resetCycle(): void {
    this.phase = 'POINT_0';
    this.cycleStartedAt = 0;
    this.peakAt = 0;
    this.peakLift = 0;
    this.peakSpread = 0;
    this.peakElevation = -1;
    this.pendingPhase = null;
    this.pendingFrames = 0;
  }
}
