import { describe, expect, it } from 'vitest';
import {
  LegAnalyzer,
  MIN_LEG_OPENING_RANGE,
  MIN_LEG_OPEN_POSITION,
} from '../leg-analyzer';

describe('LegAnalyzer — posição de abertura das pernas', () => {
  it('marca pernas abertas no pouso e posição baixa no voo de fechamento', () => {
    const analyzer = new LegAnalyzer();
    let t = 0;
    let features = analyzer.getLast();
    for (let i = 0; i < 20; i += 1) {
      features = analyzer.add(0.35, t);
      t += 20;
    }
    // Abre as pernas no voo e pousa com elas abertas.
    for (const spread of [0.7, 1.0, 1.05, 1.05]) {
      features = analyzer.add(spread, t);
      t += 20;
    }
    expect(features.range).toBeGreaterThanOrEqual(MIN_LEG_OPENING_RANGE);
    expect(features.position).toBeGreaterThanOrEqual(MIN_LEG_OPEN_POSITION);
    expect(features.max).toBeGreaterThan(features.min);

    // Fecha as pernas no voo seguinte: ainda há amplitude na janela, mas a
    // posição atual cai para a metade fechada do ciclo.
    let sawClosing = false;
    for (const spread of [0.8, 0.6, 0.45, 0.35, 0.35, 0.35]) {
      features = analyzer.add(spread, t);
      t += 20;
      if (
        features.range >= MIN_LEG_OPENING_RANGE &&
        features.position < MIN_LEG_OPEN_POSITION
      ) {
        sawClosing = true;
      }
    }
    expect(sawClosing).toBe(true);
  });

  it('não pontua pernas paradas (abertas ou fechadas)', () => {
    const analyzer = new LegAnalyzer();
    let t = 0;
    let features = analyzer.getLast();
    for (let i = 0; i < 40; i += 1) {
      features = analyzer.add(0.35, t);
      t += 20;
    }
    expect(features.range).toBe(0);
    expect(features.score).toBe(0);
    expect(features.activity).toBe(0);
  });

  it('decai suavemente quando a abertura não é informada', () => {
    const analyzer = new LegAnalyzer();
    let t = 0;
    for (let i = 0; i < 10; i += 1) {
      analyzer.add(0.35, t);
      t += 20;
    }
    for (const spread of [0.7, 1.0, 1.05, 1.05]) {
      analyzer.add(spread, t);
      t += 20;
    }
    const before = analyzer.getLast();
    expect(before.range).toBeGreaterThan(0);

    const decayed = analyzer.add(null, t);
    expect(decayed.range).toBeCloseTo(before.range * 0.9, 6);
    expect(decayed.score).toBeCloseTo(before.score * 0.85, 6);
    expect(decayed.position).toBeCloseTo(before.position, 6);
  });
});
