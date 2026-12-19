import type { WorkoutState } from '../types';

const TRANSITIONS: Record<WorkoutState, readonly WorkoutState[]> = {
  IDLE: ['READY', 'FINISHED'],
  READY: ['ACTIVE', 'MANUAL_PAUSE', 'TRACKING_LOST', 'ERROR', 'FINISHED'],
  ACTIVE: [
    'RESTING',
    'MANUAL_PAUSE',
    'TRACKING_LOST',
    'ERROR',
    'FINISHED',
  ],
  RESTING: ['ACTIVE', 'MANUAL_PAUSE', 'TRACKING_LOST', 'ERROR', 'FINISHED'],
  ERROR: ['READY', 'MANUAL_PAUSE', 'FINISHED'],
  TRACKING_LOST: ['READY', 'MANUAL_PAUSE', 'ERROR', 'FINISHED'],
  MANUAL_PAUSE: ['READY', 'FINISHED'],
  FINISHED: [],
};

export class WorkoutStateMachine {
  private state: WorkoutState;

  constructor(initial: WorkoutState = 'READY') {
    this.state = initial;
  }

  getState(): WorkoutState {
    return this.state;
  }

  canTransition(next: WorkoutState): boolean {
    return TRANSITIONS[this.state].includes(next);
  }

  transition(next: WorkoutState): boolean {
    if (this.state === next) return true;
    if (!this.canTransition(next)) return false;
    this.state = next;
    return true;
  }

  isFinished(): boolean {
    return this.state === 'FINISHED';
  }
}
