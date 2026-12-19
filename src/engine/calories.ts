import { EXERCISES } from '../constants/app';
import type {
  CalorieEstimate,
  CalorieIntensity,
  ExerciseMode,
} from '../types';
import { clamp } from '../utils/math';

/**
 * Faixas MET:
 * - Pula Corda: Compendium of Physical Activities 2011 (8,8 moderado / 12,3 vigoroso).
 * - Polichinelo: não há categoria validada. Usamos uma faixa conservadora,
 *   documentada como aproximação, por não haver o componente físico da corda.
 */
export const MET_RANGES: Record<ExerciseMode, { min: number; max: number }> = {
  'jump-rope': EXERCISES['jump-rope'].metRange,
  'shadow-rope': EXERCISES['shadow-rope'].metRange,
};

export function computeIntensity(
  mode: ExerciseMode,
  input: CalorieIntensity,
): number {
  const cadenceScore = clamp((input.cadence - 40) / 140, 0, 1);
  const regularityScore = clamp(input.regularity, 0, 1);
  const amplitudeScore = clamp(input.amplitudeScore, 0, 1);
  const armScore = clamp(input.armScore, 0, 1);

  // A cadência é apenas um dos componentes. Regularidade, amplitude e
  // participação dos braços evitam que frequência alta seja tratada
  // automaticamente como intensidade alta.
  if (mode === 'shadow-rope') {
    return clamp(
      cadenceScore * 0.38 +
        regularityScore * 0.27 +
        amplitudeScore * 0.17 +
        armScore * 0.18,
      0,
      1,
    );
  }

  return clamp(
    cadenceScore * 0.42 +
      regularityScore * 0.3 +
      amplitudeScore * 0.2 +
      armScore * 0.08,
    0,
    1,
  );
}

export function estimateCalories(
  mode: ExerciseMode,
  weightKg: number | null,
  intensityInput: CalorieIntensity,
): CalorieEstimate {
  const range = MET_RANGES[mode];
  const intensity = computeIntensity(mode, intensityInput);
  const met = range.min + (range.max - range.min) * intensity;
  const safeWeight = weightKg && weightKg > 0 ? weightKg : 0;
  const kcalPerMinute = safeWeight > 0 ? (met * 3.5 * safeWeight) / 200 : 0;
  return {
    met,
    kcalPerMinute,
    intensity,
    metRange: range,
  };
}

/**
 * Acumula calorias somente nos intervalos ativos confirmados. Nenhum método
 * permite adicionar energia em descanso, pausa ou perda de rastreamento.
 */
export class CalorieAccumulator {
  private calories = 0;
  private activeMs = 0;
  private metWeighted = 0;

  addActiveInterval(deltaMs: number, estimate: CalorieEstimate): void {
    if (deltaMs <= 0) return;
    const minutes = deltaMs / 60000;
    this.calories += estimate.kcalPerMinute * minutes;
    this.activeMs += deltaMs;
    this.metWeighted += estimate.met * deltaMs;
  }

  getCalories(): number {
    return this.calories;
  }

  getActiveMs(): number {
    return this.activeMs;
  }

  getAverageMet(): number {
    return this.activeMs > 0 ? this.metWeighted / this.activeMs : 0;
  }

  reset(): void {
    this.calories = 0;
    this.activeMs = 0;
    this.metWeighted = 0;
  }
}
