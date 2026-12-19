import { describe, expect, it } from 'vitest';
import { WorkoutTimeline } from '../timeline';

describe('WorkoutTimeline', () => {
  it('começa zerado em READY', () => {
    const timeline = new WorkoutTimeline(1000);
    expect(timeline.getState()).toBe('READY');
    expect(timeline.getTotalMs()).toBe(0);
    expect(timeline.getActiveMs()).toBe(0);
    expect(timeline.getRestMs()).toBe(0);
    expect(timeline.getPauseMs()).toBe(0);
  });

  it('avança o tempo total em READY sem acumular tempo ativo', () => {
    const timeline = new WorkoutTimeline(1000);
    const result = timeline.advance(3000);
    expect(result.deltaMs).toBe(2000);
    expect(result.activeDeltaMs).toBe(0);
    expect(timeline.getTotalMs()).toBe(2000);
    expect(timeline.getActiveMs()).toBe(0);
  });

  it('acumula tempo ativo apenas no estado ACTIVE', () => {
    const timeline = new WorkoutTimeline(0);
    timeline.transition('ACTIVE', 1000);
    timeline.advance(1600);
    expect(timeline.getActiveMs()).toBe(600);
    expect(timeline.getTotalMs()).toBe(1600);
    expect(timeline.getStateDuration('ACTIVE')).toBe(600);
  });

  it('limita cada passo ativo a 1200 ms para não contar tempo em segundo plano', () => {
    const timeline = new WorkoutTimeline(0);
    timeline.transition('ACTIVE', 1000);
    // Simula app suspenso por 10 segundos e um único callback ao voltar.
    const result = timeline.advance(11000);
    expect(result.deltaMs).toBe(10000);
    expect(result.activeDeltaMs).toBe(1200);
    expect(timeline.getActiveMs()).toBe(1200);
    // O tempo total continua usando o timestamp real.
    expect(timeline.getTotalMs()).toBe(11000);
  });

  it('não acumula tempo ativo quando allowActive é falso', () => {
    const timeline = new WorkoutTimeline(0);
    timeline.transition('ACTIVE', 1000);
    timeline.advance(1500, false);
    expect(timeline.getActiveMs()).toBe(0);
    expect(timeline.getTotalMs()).toBe(1500);
  });

  it('separa descanso e pausa manual do tempo ativo', () => {
    const timeline = new WorkoutTimeline(0);
    timeline.transition('ACTIVE', 1000);
    timeline.advance(2000);
    timeline.transition('RESTING', 2000);
    timeline.advance(4500);
    timeline.transition('MANUAL_PAUSE', 4500);
    timeline.advance(7000);
    timeline.transition('RESTING', 7000);
    timeline.advance(8000);

    expect(timeline.getActiveMs()).toBe(1000);
    expect(timeline.getRestMs()).toBe(3500);
    expect(timeline.getPauseMs()).toBe(2500);
    expect(timeline.getTotalMs()).toBe(8000);
  });

  it('ignora timestamps fora de ordem', () => {
    const timeline = new WorkoutTimeline(1000);
    timeline.advance(2000);
    const result = timeline.advance(1500);
    expect(result.deltaMs).toBe(0);
    expect(timeline.getTotalMs()).toBe(1000);
  });

  it('congela os cronômetros após finish', () => {
    const timeline = new WorkoutTimeline(0);
    timeline.transition('ACTIVE', 1000);
    timeline.finish(5000);
    expect(timeline.getState()).toBe('FINISHED');
    expect(timeline.getTotalMs()).toBe(5000);
    // Um único passo ativo de 4 s é limitado a 1200 ms pelo teto de segurança.
    expect(timeline.getActiveMs()).toBe(1200);

    timeline.advance(20000);
    timeline.transition('ACTIVE', 20000);
    timeline.finish(30000);
    expect(timeline.getTotalMs()).toBe(5000);
    expect(timeline.getActiveMs()).toBe(1200);
    expect(timeline.getState()).toBe('FINISHED');
  });
});
