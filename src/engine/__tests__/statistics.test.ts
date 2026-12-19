import { describe, expect, it } from 'vitest';
import type { WorkoutRecord } from '../../types';
import {
  activeDaysInLast,
  aggregate,
  buildDailySeries,
  filterRecords,
  modeBreakdown,
  recordsLast7Days,
} from '../statistics';
import { daysAgo, formatDayKey, startOfDay } from '../../utils/time';

function makeRecord(
  overrides: Partial<WorkoutRecord> & { id: string },
): WorkoutRecord {
  return {
    schemaVersion: 1,
    mode: 'jump-rope',
    startedAt: new Date().toISOString(),
    endedAt: new Date().toISOString(),
    jumps: 100,
    calories: 50,
    totalMs: 120_000,
    activeMs: 60_000,
    restMs: 20_000,
    pauseMs: 0,
    pauseCount: 0,
    restPeriodCount: 1,
    avgJumpsPerMinute: 100,
    peakCadence: 120,
    longestStreak: 100,
    metEstimate: 10,
    intensity: 0.5,
    trackingQuality: 0.9,
    calibrationQuality: 0.9,
    appVersion: '1.0.0',
    ...overrides,
  };
}

describe('estatísticas do histórico', () => {
  it('agrega apenas os valores reais dos registros', () => {
    const records = [
      makeRecord({
        id: 'a',
        jumps: 100,
        activeMs: 60_000,
        totalMs: 120_000,
        calories: 40,
        longestStreak: 80,
        trackingQuality: 0.9,
      }),
      makeRecord({
        id: 'b',
        mode: 'shadow-rope',
        jumps: 50,
        activeMs: 30_000,
        totalMs: 90_000,
        calories: 20,
        longestStreak: 50,
        trackingQuality: 0.7,
      }),
    ];
    const stats = aggregate(records);
    expect(stats.workouts).toBe(2);
    expect(stats.jumps).toBe(150);
    expect(stats.activeMs).toBe(90_000);
    expect(stats.totalMs).toBe(210_000);
    expect(stats.calories).toBe(60);
    expect(stats.avgCadence).toBeCloseTo(100, 6);
    expect(stats.longestStreak).toBe(80);
    expect(stats.avgTrackingQuality).toBeCloseTo(0.8, 6);

    const empty = aggregate([]);
    expect(empty.workouts).toBe(0);
    expect(empty.avgCadence).toBe(0);
    expect(empty.avgTrackingQuality).toBe(0);
  });

  it('filtra por modalidade e período sem incluir treinos antigos', () => {
    const today = startOfDay(new Date());
    const recent = new Date(today);
    recent.setHours(12, 0, 0, 0);
    const tenDaysAgo = new Date(today);
    tenDaysAgo.setDate(today.getDate() - 10);
    tenDaysAgo.setHours(12, 0, 0, 0);
    const fortyDaysAgo = new Date(today);
    fortyDaysAgo.setDate(today.getDate() - 40);
    fortyDaysAgo.setHours(12, 0, 0, 0);

    const records = [
      makeRecord({ id: 'today-corda', startedAt: recent.toISOString() }),
      makeRecord({
        id: 'today-chinelo',
        mode: 'shadow-rope',
        startedAt: recent.toISOString(),
      }),
      makeRecord({ id: '10d', startedAt: tenDaysAgo.toISOString() }),
      makeRecord({ id: '40d', startedAt: fortyDaysAgo.toISOString() }),
    ];

    expect(filterRecords(records, 'all', '7d').map((r) => r.id)).toEqual([
      'today-corda',
      'today-chinelo',
    ]);
    const thirty = filterRecords(records, 'all', '30d').map((r) => r.id);
    expect(thirty).toContain('10d');
    expect(thirty).not.toContain('40d');
    expect(filterRecords(records, 'shadow-rope', 'all').map((r) => r.id)).toEqual([
      'today-chinelo',
    ]);
    expect(filterRecords(records, 'jump-rope', '7d')).toHaveLength(1);
    expect(filterRecords(records, 'all', 'all')).toHaveLength(4);
  });

  it('monta a série diária com os dias na ordem cronológica e separa modalidades', () => {
    const today = startOfDay(new Date());
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 3);
    yesterday.setHours(10, 0, 0, 0);

    const records = [
      makeRecord({
        id: 'corda',
        startedAt: new Date().toISOString(),
        activeMs: 120_000,
        jumps: 200,
        calories: 30,
      }),
      makeRecord({
        id: 'chinelo',
        mode: 'shadow-rope',
        startedAt: new Date().toISOString(),
        activeMs: 60_000,
        jumps: 80,
        calories: 12,
      }),
      makeRecord({
        id: 'antigo',
        startedAt: yesterday.toISOString(),
        activeMs: 180_000,
        jumps: 300,
        calories: 45,
      }),
      makeRecord({
        id: 'fora-da-janela',
        startedAt: new Date(today.getTime() - 10 * 86_400_000).toISOString(),
      }),
    ];

    const series = buildDailySeries(records, 7);
    expect(series).toHaveLength(7);
    expect(series[series.length - 1].dayKey).toBe(formatDayKey(today));

    const last = series[series.length - 1];
    expect(last.workouts).toBe(2);
    expect(last.activeMin).toBeCloseTo(3, 6);
    expect(last.jumpRopeActiveMin).toBeCloseTo(2, 6);
    expect(last.shadowRopeActiveMin).toBeCloseTo(1, 6);
    expect(last.jumps).toBe(280);
    expect(last.calories).toBe(42);

    const threeDaysBack = series[series.length - 4];
    expect(threeDaysBack.dayKey).toBe(formatDayKey(yesterday));
    expect(threeDaysBack.activeMin).toBeCloseTo(3, 6);
    expect(threeDaysBack.workouts).toBe(1);

    // Filtro de modalidade também vale para o gráfico.
    const onlyShadow = buildDailySeries(records, 7, 'shadow-rope');
    const lastShadow = onlyShadow[onlyShadow.length - 1];
    expect(lastShadow.activeMin).toBeCloseTo(1, 6);
    expect(lastShadow.jumpRopeActiveMin).toBe(0);
    expect(onlyShadow[series.length - 4].workouts).toBe(0);

    // Nenhum registro fora da janela entra na série.
    expect(series.reduce((sum, point) => sum + point.workouts, 0)).toBe(3);
  });

  it('conta dias ativos e treinos dos últimos 7 dias', () => {
    const today = startOfDay(new Date());
    const twoDaysAgo = new Date(today);
    twoDaysAgo.setDate(today.getDate() - 2);
    twoDaysAgo.setHours(9, 0, 0, 0);
    const sixDaysAgo = new Date(today);
    sixDaysAgo.setDate(today.getDate() - 6);
    sixDaysAgo.setHours(9, 0, 0, 0);
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setDate(today.getDate() - 7);
    sevenDaysAgo.setHours(9, 0, 0, 0);

    const records = [
      makeRecord({ id: '1', startedAt: new Date().toISOString() }),
      makeRecord({ id: '2', startedAt: new Date().toISOString() }),
      makeRecord({ id: '3', startedAt: twoDaysAgo.toISOString() }),
      makeRecord({ id: '4', startedAt: sixDaysAgo.toISOString() }),
      makeRecord({ id: '5', startedAt: sevenDaysAgo.toISOString() }),
    ];

    expect(recordsLast7Days(records).map((r) => r.id)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(activeDaysInLast(records, 7)).toBe(3);
    expect(activeDaysInLast(records, 1)).toBe(1);
    expect(activeDaysInLast([], 7)).toBe(0);
    // O corte de 7 dias começa exatamente na meia-noite de seis dias atrás.
    expect(daysAgo(6)).toEqual(startOfDay(sixDaysAgo));
  });

  it('separa o agregado por modalidade', () => {
    const records = [
      makeRecord({ id: 'a', mode: 'jump-rope', jumps: 100, calories: 40 }),
      makeRecord({
        id: 'b',
        mode: 'shadow-rope',
        jumps: 60,
        calories: 20,
        activeMs: 30_000,
      }),
      makeRecord({ id: 'c', mode: 'jump-rope', jumps: 50, calories: 10 }),
    ];
    const byMode = modeBreakdown(records);
    expect(byMode['jump-rope'].workouts).toBe(2);
    expect(byMode['jump-rope'].jumps).toBe(150);
    expect(byMode['jump-rope'].calories).toBe(50);
    expect(byMode['shadow-rope'].workouts).toBe(1);
    expect(byMode['shadow-rope'].jumps).toBe(60);
    expect(byMode['shadow-rope'].calories).toBe(20);
  });
});
