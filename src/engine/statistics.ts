import type { ExerciseMode, WorkoutRecord } from '../types';
import { daysAgo, formatDayKey, startOfDay } from '../utils/time';

export interface AggregateStats {
  workouts: number;
  jumps: number;
  activeMs: number;
  totalMs: number;
  calories: number;
  avgCadence: number;
  longestStreak: number;
  avgTrackingQuality: number;
}

export type PeriodFilter = '7d' | '30d' | '90d' | 'all';
export type ModeFilter = 'all' | ExerciseMode;

export function aggregate(records: WorkoutRecord[]): AggregateStats {
  const workouts = records.length;
  const jumps = records.reduce((sum, record) => sum + record.jumps, 0);
  const activeMs = records.reduce((sum, record) => sum + record.activeMs, 0);
  const totalMs = records.reduce((sum, record) => sum + record.totalMs, 0);
  const calories = records.reduce((sum, record) => sum + record.calories, 0);
  const avgCadence =
    activeMs > 0 ? jumps / (activeMs / 60000) : 0;
  const longestStreak = records.reduce(
    (best, record) => Math.max(best, record.longestStreak),
    0,
  );
  const avgTrackingQuality =
    workouts > 0
      ? records.reduce((sum, record) => sum + record.trackingQuality, 0) / workouts
      : 0;

  return {
    workouts,
    jumps,
    activeMs,
    totalMs,
    calories,
    avgCadence,
    longestStreak,
    avgTrackingQuality,
  };
}

export function filterRecords(
  records: WorkoutRecord[],
  mode: ModeFilter,
  period: PeriodFilter,
): WorkoutRecord[] {
  const cutoff =
    period === '7d'
      ? daysAgo(6)
      : period === '30d'
        ? daysAgo(29)
        : period === '90d'
          ? daysAgo(89)
          : null;

  return records.filter((record) => {
    if (mode !== 'all' && record.mode !== mode) return false;
    if (cutoff && new Date(record.startedAt) < cutoff) return false;
    return true;
  });
}

export interface DailyPoint {
  dayKey: string;
  label: string;
  jumpRopeActiveMin: number;
  shadowRopeActiveMin: number;
  activeMin: number;
  jumps: number;
  calories: number;
  workouts: number;
}

export function buildDailySeries(
  records: WorkoutRecord[],
  days: number,
  mode: ModeFilter = 'all',
): DailyPoint[] {
  const today = startOfDay(new Date());
  const points: DailyPoint[] = [];
  const byDay = new Map<string, DailyPoint>();

  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);
    const key = formatDayKey(date);
    const point: DailyPoint = {
      dayKey: key,
      label: new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
      }).format(date),
      jumpRopeActiveMin: 0,
      shadowRopeActiveMin: 0,
      activeMin: 0,
      jumps: 0,
      calories: 0,
      workouts: 0,
    };
    points.push(point);
    byDay.set(key, point);
  }

  for (const record of records) {
    if (mode !== 'all' && record.mode !== mode) continue;
    const key = formatDayKey(new Date(record.startedAt));
    const point = byDay.get(key);
    if (!point) continue;
    const activeMin = record.activeMs / 60000;
    point.activeMin += activeMin;
    point.jumps += record.jumps;
    point.calories += record.calories;
    point.workouts += 1;
    if (record.mode === 'jump-rope') {
      point.jumpRopeActiveMin += activeMin;
    } else {
      point.shadowRopeActiveMin += activeMin;
    }
  }

  return points;
}

export function activeDaysInLast(records: WorkoutRecord[], days: number): number {
  const cutoff = daysAgo(days - 1);
  const set = new Set<string>();
  for (const record of records) {
    const date = new Date(record.startedAt);
    if (date >= cutoff) set.add(formatDayKey(date));
  }
  return set.size;
}

export function recordsLast7Days(records: WorkoutRecord[]): WorkoutRecord[] {
  const cutoff = daysAgo(6);
  return records.filter((record) => new Date(record.startedAt) >= cutoff);
}

export function modeBreakdown(
  records: WorkoutRecord[],
): Record<ExerciseMode, AggregateStats> {
  return {
    'jump-rope': aggregate(records.filter((record) => record.mode === 'jump-rope')),
    'shadow-rope': aggregate(
      records.filter((record) => record.mode === 'shadow-rope'),
    ),
  };
}
