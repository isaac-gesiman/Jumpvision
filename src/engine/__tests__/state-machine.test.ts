import { describe, expect, it } from 'vitest';
import { WorkoutStateMachine } from '../state-machine';

describe('WorkoutStateMachine', () => {
  it('permite apenas transições previstas', () => {
    const machine = new WorkoutStateMachine('READY');
    expect(machine.canTransition('ACTIVE')).toBe(true);
    expect(machine.canTransition('MANUAL_PAUSE')).toBe(true);
    expect(machine.canTransition('IDLE')).toBe(false);
    expect(machine.transition('IDLE')).toBe(false);
    expect(machine.getState()).toBe('READY');
  });

  it('trata a transição para o mesmo estado como válida', () => {
    const machine = new WorkoutStateMachine('ACTIVE');
    expect(machine.transition('ACTIVE')).toBe(true);
    expect(machine.getState()).toBe('ACTIVE');
  });

  it('ACTIVE pode ir para RESTING, pausa, perda de rastreio, erro ou fim', () => {
    for (const next of [
      'RESTING',
      'MANUAL_PAUSE',
      'TRACKING_LOST',
      'ERROR',
      'FINISHED',
    ] as const) {
      const machine = new WorkoutStateMachine('ACTIVE');
      expect(machine.transition(next)).toBe(true);
      expect(machine.getState()).toBe(next);
    }
  });

  it('RESTING volta para ACTIVE e MANUAL_PAUSE só sai para READY ou FINISHED', () => {
    const resting = new WorkoutStateMachine('RESTING');
    expect(resting.transition('ACTIVE')).toBe(true);

    const paused = new WorkoutStateMachine('MANUAL_PAUSE');
    expect(paused.transition('ACTIVE')).toBe(false);
    expect(paused.transition('RESTING')).toBe(false);
    expect(paused.transition('ERROR')).toBe(false);
    expect(paused.transition('READY')).toBe(true);
  });

  it('ERROR e TRACKING_LOST se recuperam por READY', () => {
    const error = new WorkoutStateMachine('ERROR');
    expect(error.transition('TRACKING_LOST')).toBe(false);
    expect(error.transition('ACTIVE')).toBe(false);
    expect(error.transition('READY')).toBe(true);
    expect(error.isFinished()).toBe(false);

    const lost = new WorkoutStateMachine('TRACKING_LOST');
    expect(lost.transition('READY')).toBe(true);
  });

  it('FINISHED é terminal', () => {
    const machine = new WorkoutStateMachine('FINISHED');
    expect(machine.isFinished()).toBe(true);
    for (const next of [
      'READY',
      'ACTIVE',
      'RESTING',
      'MANUAL_PAUSE',
      'ERROR',
      'TRACKING_LOST',
      'FINISHED',
    ] as const) {
      if (next !== 'FINISHED') {
        expect(machine.transition(next)).toBe(false);
      }
    }
    expect(machine.getState()).toBe('FINISHED');
  });
});
