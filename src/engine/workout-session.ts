import { APP_VERSION } from '../constants/app';
import type {
  ArmFeatures,
  BodyFeatures,
  CalibrationBaseline,
  CalorieEstimate,
  ClassificationResult,
  ExerciseMode,
  SessionSnapshot,
  TrackingQuality,
  WorkoutRecord,
  WorkoutState,
} from '../types';
import { createId } from '../utils/id';
import { clamp } from '../utils/math';
import { CalorieAccumulator, estimateCalories } from './calories';
import {
  MovementClassifier,
  type RopeEvidence,
} from './movement-classifier';
import { WorkoutStateMachine } from './state-machine';
import { WorkoutTimeline } from './timeline';

const ACTIVE_GRACE_MS = 1500;
const TRACKING_LOSS_MS = 650;
const TRACKING_RESTORE_MS = 450;

export interface WorkoutSessionOptions {
  mode: ExerciseMode;
  weightKg: number | null;
  baseline: CalibrationBaseline | null;
  /** Qualidade da calibração guiada; null/ausente usa a qualidade da linha de base automática. */
  calibrationQuality?: number | null;
  now?: number;
  startedAtEpoch?: number;
}

export interface VisionInput {
  body: BodyFeatures | null;
  arm: ArmFeatures | null;
  now: number;
  ropeEvidence?: RopeEvidence;
}

function qualityToScore(quality: TrackingQuality): number {
  switch (quality) {
    case 'good':
      return 1;
    case 'fair':
      return 0.7;
    case 'poor':
      return 0.4;
    default:
      return 0;
  }
}

/**
 * Motor do treino: máquina de estados, cronômetros independentes, contagem de
 * saltos confirmados, sequências, pausas, descanso e calorias por tempo ativo.
 */
export class WorkoutSession {
  readonly id: string;
  readonly mode: ExerciseMode;
  readonly classifier: MovementClassifier;
  private readonly timeline: WorkoutTimeline;
  private readonly machine = new WorkoutStateMachine('READY');
  private readonly calorieAccumulator = new CalorieAccumulator();
  private readonly startedAtEpoch: number;
  private readonly weightKg: number | null;
  private readonly initialCalibrationQuality: number | null;

  private allowActive = true;
  private jumps = 0;
  private currentStreak = 0;
  private longestStreak = 0;
  private pauseCount = 0;
  private restPeriodCount = 0;
  private peakCadence = 0;
  private lastValidAt = -Infinity;
  private lastResult: ClassificationResult | null = null;
  private unreliableSince: number | null = null;
  private reliableSince: number | null = null;
  private qualitySum = 0;
  private qualitySamples = 0;
  private currentEstimate: CalorieEstimate;
  private finishedRecord: WorkoutRecord | null = null;

  constructor(options: WorkoutSessionOptions) {
    const now = options.now ?? performance.now();
    this.id = createId('workout');
    this.mode = options.mode;
    this.weightKg = options.weightKg;
    this.initialCalibrationQuality = options.calibrationQuality ?? null;
    this.startedAtEpoch = options.startedAtEpoch ?? Date.now();
    this.timeline = new WorkoutTimeline(now);
    this.classifier = new MovementClassifier(options.mode, options.baseline);
    this.currentEstimate = estimateCalories(this.mode, this.weightKg, {
      cadence: 0,
      regularity: 0,
      armScore: 0,
      amplitudeScore: 0,
    });
  }

  getState(): WorkoutState {
    return this.machine.getState();
  }

  setAllowActive(value: boolean): void {
    this.allowActive = value;
  }

  processVision(input: VisionInput): ClassificationResult {
    const { now } = input;
    this.tick(now);

    const result = this.classifier.process({
      body: input.body,
      arm: input.arm,
      now,
      ropeEvidence: input.ropeEvidence,
    });
    this.lastResult = result;
    this.qualitySum += qualityToScore(result.trackingQuality);
    this.qualitySamples += 1;

    const state = this.machine.getState();
    if (state === 'FINISHED') return result;

    if (state === 'MANUAL_PAUSE') {
      return result;
    }

    if (!result.trackingReliable) {
      if (this.unreliableSince === null) this.unreliableSince = now;
      this.reliableSince = null;
      if (
        state !== 'TRACKING_LOST' &&
        state !== 'ERROR' &&
        now - this.unreliableSince >= TRACKING_LOSS_MS
      ) {
        this.transition('TRACKING_LOST', now);
        this.currentStreak = 0;
      }
      return result;
    }

    this.unreliableSince = null;

    if (state === 'TRACKING_LOST') {
      if (this.reliableSince === null) this.reliableSince = now;
      if (now - this.reliableSince >= TRACKING_RESTORE_MS) {
        this.reliableSince = null;
        this.transition('READY', now);
        this.lastValidAt = now;
        this.classifier.resetCycle();
      }
      return result;
    }

    if (state === 'ERROR') return result;

    if (result.confirmedJump) {
      if (state !== 'ACTIVE') {
        this.transition('ACTIVE', now);
      }
      this.jumps += 1;
      this.currentStreak += 1;
      this.longestStreak = Math.max(this.longestStreak, this.currentStreak);
      this.lastValidAt = now;
      this.peakCadence = Math.max(this.peakCadence, result.cadence);
      this.updateCalorieEstimate(now);
    }

    return result;
  }

  tick(now: number): SessionSnapshot {
    if (this.machine.getState() === 'FINISHED') {
      return this.getSnapshot();
    }

    const advance = this.timeline.advance(now, this.allowActive);
    if (advance.activeDeltaMs > 0) {
      this.updateCalorieEstimate(now);
      this.calorieAccumulator.addActiveInterval(
        advance.activeDeltaMs,
        this.currentEstimate,
      );
    }

    if (
      this.machine.getState() === 'ACTIVE' &&
      now - this.lastValidAt > ACTIVE_GRACE_MS
    ) {
      this.transition('RESTING', now);
      this.currentStreak = 0;
    }

    return this.getSnapshot();
  }

  manualPause(now: number): void {
    const state = this.machine.getState();
    if (state === 'FINISHED' || state === 'MANUAL_PAUSE' || state === 'IDLE') return;
    this.tick(now);
    this.transition('MANUAL_PAUSE', now);
    this.pauseCount += 1;
    this.currentStreak = 0;
    this.classifier.resetCycle();
    this.unreliableSince = null;
    this.reliableSince = null;
  }

  manualResume(now: number): void {
    if (this.machine.getState() !== 'MANUAL_PAUSE') return;
    this.tick(now);
    this.transition('READY', now);
    this.lastValidAt = now;
    this.classifier.resetCycle();
  }

  markTrackingLost(now: number): void {
    const state = this.machine.getState();
    if (state === 'FINISHED' || state === 'MANUAL_PAUSE') return;
    this.tick(now);
    if (state !== 'TRACKING_LOST') {
      this.transition('TRACKING_LOST', now);
    }
    this.currentStreak = 0;
    this.unreliableSince = null;
    this.reliableSince = null;
    this.classifier.resetCycle();
  }

  markError(now: number): void {
    const state = this.machine.getState();
    if (state === 'FINISHED' || state === 'MANUAL_PAUSE') return;
    this.tick(now);
    if (state !== 'ERROR') {
      this.transition('ERROR', now);
    }
    this.currentStreak = 0;
    this.unreliableSince = null;
    this.reliableSince = null;
    this.classifier.resetCycle();
  }

  recoverFromError(now: number): void {
    if (this.machine.getState() !== 'ERROR') return;
    this.tick(now);
    this.transition('READY', now);
    this.lastValidAt = now;
    this.classifier.resetCycle();
  }

  /**
   * Usado na troca de câmera: preserva contadores, cronômetros e calorias,
   * mas invalida a linha de base e exige nova estabilização do rastreamento.
   */
  recalibrate(now: number): void {
    const state = this.machine.getState();
    if (state === 'FINISHED') return;
    this.tick(now);
    if (state === 'ACTIVE' || state === 'RESTING') {
      this.transition('TRACKING_LOST', now);
      this.transition('READY', now);
    } else if (state === 'TRACKING_LOST' || state === 'ERROR') {
      this.transition('READY', now);
    }
    this.classifier.resetBaseline();
    this.classifier.resetCycle();
    this.currentStreak = 0;
    this.unreliableSince = null;
    this.reliableSince = null;
    this.lastValidAt = now;
  }

  finish(now: number): WorkoutRecord {
    if (this.finishedRecord) return this.finishedRecord;

    this.tick(now);
    this.transition('FINISHED', now);
    this.timeline.finish(now, this.allowActive);
    this.currentStreak = 0;

    const activeMs = this.timeline.getActiveMs();
    const totalMs = this.timeline.getTotalMs();
    const restMs = this.timeline.getRestMs();
    const pauseMs = this.timeline.getPauseMs();
    const avgJumpsPerMinute =
      activeMs > 0 ? this.jumps / (activeMs / 60000) : 0;
    const avgMet =
      this.calorieAccumulator.getActiveMs() > 0
        ? this.calorieAccumulator.getAverageMet()
        : this.currentEstimate.met;

    this.finishedRecord = {
      schemaVersion: 1,
      id: this.id,
      mode: this.mode,
      startedAt: new Date(this.startedAtEpoch).toISOString(),
      endedAt: new Date(this.startedAtEpoch + totalMs).toISOString(),
      jumps: this.jumps,
      calories: this.calorieAccumulator.getCalories(),
      totalMs,
      activeMs,
      restMs,
      pauseMs,
      pauseCount: this.pauseCount,
      restPeriodCount: this.restPeriodCount,
      avgJumpsPerMinute,
      peakCadence: this.peakCadence,
      longestStreak: this.longestStreak,
      metEstimate: avgMet,
      intensity: this.currentEstimate.intensity,
      trackingQuality:
        this.qualitySamples > 0 ? this.qualitySum / this.qualitySamples : 0,
      calibrationQuality:
        this.initialCalibrationQuality ??
        this.classifier.getDetector().getBaseline()?.quality ??
        0,
      appVersion: APP_VERSION,
    };

    return this.finishedRecord;
  }

  getRecord(): WorkoutRecord | null {
    return this.finishedRecord;
  }

  getSnapshot(): SessionSnapshot {
    const state = this.machine.getState();
    const result = this.lastResult;
    let trackingQuality: TrackingQuality = result?.trackingQuality ?? 'poor';
    if (state === 'TRACKING_LOST') trackingQuality = 'lost';
    if (state === 'MANUAL_PAUSE' || state === 'FINISHED') {
      trackingQuality = result?.trackingQuality ?? trackingQuality;
    }

    let message = result?.message ?? null;
    if (state === 'TRACKING_LOST') message = 'Rastreamento perdido';
    if (state === 'ERROR') message = 'Câmera indisponível';
    if (state === 'MANUAL_PAUSE') message = 'Treino pausado';

    return {
      state,
      recognitionState: result?.recognitionState ?? 'PREPARING',
      mode: this.mode,
      jumps: this.jumps,
      calories: this.calorieAccumulator.getCalories(),
      totalMs: this.timeline.getTotalMs(),
      activeMs: this.timeline.getActiveMs(),
      restMs: this.timeline.getRestMs(),
      pauseMs: this.timeline.getPauseMs(),
      pauseCount: this.pauseCount,
      restPeriodCount: this.restPeriodCount,
      cadence: result?.cadence ?? 0,
      regularity: result?.regularity ?? 0,
      currentStreak: this.currentStreak,
      longestStreak: this.longestStreak,
      trackingQuality,
      message,
      isAirborne: result?.isAirborne ?? false,
      intensity: this.currentEstimate.intensity,
      met: this.currentEstimate.met,
      weightKg: this.weightKg ?? 0,
      baselineReady: this.classifier.getDetector().hasBaseline(),
    };
  }

  private transition(next: WorkoutState, now: number): void {
    if (this.machine.getState() === next) return;
    const previous = this.machine.getState();
    this.timeline.transition(next, now, this.allowActive);
    const ok = this.machine.transition(next);
    if (!ok) {
      // Reverte o timeline para o estado anterior caso a transição seja inválida.
      this.timeline.transition(previous, now, this.allowActive);
      return;
    }
    if (next === 'RESTING') {
      this.restPeriodCount += 1;
    }
  }

  private updateCalorieEstimate(now: number): void {
    const lastJump = this.classifier.getLastConfirmedAt();
    const elapsed = lastJump > 0 ? now - lastJump : 0;
    const decay =
      elapsed <= 900 ? 1 : clamp(1 - (elapsed - 900) / 1400, 0.25, 1);
    this.currentEstimate = estimateCalories(this.mode, this.weightKg, {
      cadence: this.classifier.getCadence() * decay,
      regularity: this.classifier.getRegularity() * decay,
      armScore: (this.lastResult?.armScore ?? 0) * decay,
      amplitudeScore: this.classifier.getLastAmplitudeScore() * decay,
    });
  }
}
