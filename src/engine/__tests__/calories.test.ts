import { describe, expect, it } from 'vitest';
import {
  CalorieAccumulator,
  MET_RANGES,
  computeIntensity,
  estimateCalories,
} from '../calories';

const ZERO_INTENSITY = {
  cadence: 0,
  regularity: 0,
  armScore: 0,
  amplitudeScore: 0,
};

const PEAK_INTENSITY = {
  cadence: 220,
  regularity: 1,
  armScore: 1,
  amplitudeScore: 1,
};

describe('calorias e MET', () => {
  it('usa as faixas MET documentadas para cada modalidade', () => {
    expect(MET_RANGES['jump-rope']).toEqual({ min: 8.8, max: 12.3 });
    expect(MET_RANGES['shadow-rope']).toEqual({ min: 6.5, max: 9.5 });
  });

  it('aplica kcal/min = MET × 3,5 × kg ÷ 200', () => {
    const low = estimateCalories('jump-rope', 70, ZERO_INTENSITY);
    expect(low.intensity).toBe(0);
    expect(low.met).toBeCloseTo(8.8, 6);
    expect(low.kcalPerMinute).toBeCloseTo((8.8 * 3.5 * 70) / 200, 6);
    expect(low.kcalPerMinute).toBeCloseTo(10.78, 2);

    const high = estimateCalories('jump-rope', 70, PEAK_INTENSITY);
    expect(high.intensity).toBeCloseTo(1, 10);
    expect(high.met).toBeCloseTo(12.3, 6);
    expect(high.kcalPerMinute).toBeCloseTo((12.3 * 3.5 * 70) / 200, 6);

    const shadow = estimateCalories('shadow-rope', 80, PEAK_INTENSITY);
    expect(shadow.met).toBeCloseTo(9.5, 6);
    expect(shadow.kcalPerMinute).toBeCloseTo((9.5 * 3.5 * 80) / 200, 6);
  });

  it('interpola o MET conforme a intensidade', () => {
    const mid = estimateCalories('jump-rope', 70, {
      cadence: 110,
      regularity: 0.5,
      armScore: 0.5,
      amplitudeScore: 0.5,
    });
    expect(mid.intensity).toBeGreaterThan(0);
    expect(mid.intensity).toBeLessThan(1);
    expect(mid.met).toBeGreaterThan(8.8);
    expect(mid.met).toBeLessThan(12.3);
  });

  it('não estima calorias sem peso válido', () => {
    const missing = estimateCalories('jump-rope', null, PEAK_INTENSITY);
    expect(missing.kcalPerMinute).toBe(0);
    const zero = estimateCalories('jump-rope', 0, PEAK_INTENSITY);
    expect(zero.kcalPerMinute).toBe(0);
  });

  it('a intensidade cresce com cadência, regularidade, amplitude e braços', () => {
    const base = computeIntensity('jump-rope', {
      cadence: 60,
      regularity: 0.3,
      armScore: 0.2,
      amplitudeScore: 0.2,
    });
    const moreCadence = computeIntensity('jump-rope', {
      cadence: 160,
      regularity: 0.3,
      armScore: 0.2,
      amplitudeScore: 0.2,
    });
    const moreRegular = computeIntensity('jump-rope', {
      cadence: 60,
      regularity: 0.9,
      armScore: 0.2,
      amplitudeScore: 0.2,
    });
    expect(moreCadence).toBeGreaterThan(base);
    expect(moreRegular).toBeGreaterThan(base);
    // Cadência alta sem regularidade não leva a intensidade máxima.
    const erratic = computeIntensity('jump-rope', {
      cadence: 220,
      regularity: 0,
      armScore: 0,
      amplitudeScore: 0,
    });
    expect(erratic).toBeLessThan(0.6);
    // Cadência abaixo de 40/min não pontua.
    const slow = computeIntensity('jump-rope', {
      cadence: 20,
      regularity: 0,
      armScore: 0,
      amplitudeScore: 0,
    });
    expect(slow).toBe(0);
  });

  it('acumula energia apenas nos intervalos ativos informados', () => {
    const accumulator = new CalorieAccumulator();
    const estimate = estimateCalories('jump-rope', 70, ZERO_INTENSITY);

    accumulator.addActiveInterval(60_000, estimate);
    expect(accumulator.getCalories()).toBeCloseTo(10.78, 4);
    expect(accumulator.getActiveMs()).toBe(60_000);
    expect(accumulator.getAverageMet()).toBeCloseTo(8.8, 6);
    expect(accumulator.getActiveMs()).toBe(60_000);

    // Intervalos inválidos são ignorados.
    accumulator.addActiveInterval(0, estimate);
    accumulator.addActiveInterval(-500, estimate);
    expect(accumulator.getCalories()).toBeCloseTo(10.78, 4);
    expect(accumulator.getActiveMs()).toBe(60_000);
  });

  it('calcula o MET médio ponderado pelo tempo ativo', () => {
    const accumulator = new CalorieAccumulator();
    const low = estimateCalories('jump-rope', 70, ZERO_INTENSITY); // 8.8
    const high = estimateCalories('jump-rope', 70, PEAK_INTENSITY); // 12.3
    accumulator.addActiveInterval(30_000, low);
    accumulator.addActiveInterval(30_000, high);
    expect(accumulator.getAverageMet()).toBeCloseTo((8.8 + 12.3) / 2, 6);
    expect(accumulator.getCalories()).toBeCloseTo(
      (low.kcalPerMinute + high.kcalPerMinute) / 2,
      6,
    );

    accumulator.reset();
    expect(accumulator.getCalories()).toBe(0);
    expect(accumulator.getActiveMs()).toBe(0);
    expect(accumulator.getAverageMet()).toBe(0);
  });
});
