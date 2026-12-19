import type { WorkoutState } from '../types';

const INITIAL_STATE_DURATIONS: Record<WorkoutState, number> = {
  IDLE: 0,
  READY: 0,
  ACTIVE: 0,
  RESTING: 0,
  ERROR: 0,
  TRACKING_LOST: 0,
  MANUAL_PAUSE: 0,
  FINISHED: 0,
};

export interface TimelineAdvance {
  deltaMs: number;
  activeDeltaMs: number;
  totalMs: number;
}

/**
 * Fonte de verdade dos cronômetros. Usa apenas timestamps de alta resolução,
 * nunca a quantidade de callbacks de setInterval/renderização.
 */
export class WorkoutTimeline {
  readonly startedAt: number;
  private lastAt: number;
  private finishAt: number | null = null;
  private state: WorkoutState = 'READY';
  private activeMs = 0;
  private stateDurations: Record<WorkoutState, number> = { ...INITIAL_STATE_DURATIONS };

  constructor(startedAt: number) {
    this.startedAt = startedAt;
    this.lastAt = startedAt;
  }

  getState(): WorkoutState {
    return this.state;
  }

  getStateDuration(state: WorkoutState): number {
    return this.stateDurations[state];
  }

  getActiveMs(): number {
    return this.activeMs;
  }

  getTotalMs(): number {
    return Math.max(0, (this.finishAt ?? this.lastAt) - this.startedAt);
  }

  getRestMs(): number {
    return this.stateDurations.RESTING;
  }

  getPauseMs(): number {
    return this.stateDurations.MANUAL_PAUSE;
  }

  advance(now: number, allowActive = true, maxActiveStepMs = 1200): TimelineAdvance {
    if (this.finishAt !== null) {
      return { deltaMs: 0, activeDeltaMs: 0, totalMs: this.getTotalMs() };
    }

    const deltaMs = Math.max(0, now - this.lastAt);
    if (deltaMs === 0) {
      return { deltaMs: 0, activeDeltaMs: 0, totalMs: this.getTotalMs() };
    }

    this.stateDurations[this.state] += deltaMs;
    let activeDeltaMs = 0;

    if (this.state === 'ACTIVE' && allowActive) {
      // Evita contabilizar tempo ativo após suspensão da aba/app. O tempo total
      // continua usando o timestamp real, mas o tempo ativo tem um teto por passo.
      activeDeltaMs = Math.min(deltaMs, maxActiveStepMs);
      this.activeMs += activeDeltaMs;
    }

    this.lastAt = now;
    return { deltaMs, activeDeltaMs, totalMs: this.getTotalMs() };
  }

  transition(next: WorkoutState, now: number, allowActive = true): void {
    if (this.finishAt !== null) return;
    this.advance(now, allowActive);
    this.state = next;
  }

  finish(now: number, allowActive = true): void {
    if (this.finishAt !== null) return;
    this.advance(now, allowActive);
    this.state = 'FINISHED';
    this.finishAt = now;
  }
}
