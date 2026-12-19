import type { LegFeatures } from '../types';
import { clamp } from '../utils/math';

interface LegSample {
  t: number;
  spread: number;
}

// Janela curta para detectar o ciclo de abrir/fechar as pernas sem exigir
// histórico longo (a abertura costuma acompanhar cada salto ou dois).
const WINDOW_MS = 1200;
const MIN_WINDOW_MS = 160;
const MIN_SAMPLES = 4;
// Suavização exponencial da abertura: um único frame com ruído não marca
// pico/posição de perna aberta nem fecha o ciclo.
const SMOOTHING = 0.55;

/**
 * Amplitude mínima de abertura (em escala de tronco) na janela recente para
 * considerar que as pernas se abriram. Valor propositalmente baixo: o objetivo
 * é reconhecer que as pernas estão sendo abertas, não exigir a abertura ideal.
 * Quem abre pouco (ou tem pernas mais curtas) ainda conta, desde que pule.
 * Antes era 0,18 e reprovava aberturas parciais (~0,13–0,17).
 */
export const MIN_LEG_OPENING_RANGE = 0.08;

/**
 * Posição mínima na janela recente para considerar que o salto aconteceu com
 * as pernas abertas (fase de abertura do Polichinelo). Posições abaixo disso
 * são a metade de fechamento do ciclo e não geram contagem nem erro. Ajustado
 * para 0,4 (antes 0,65) para aceitar pouso com abertura parcial.
 */
export const MIN_LEG_OPEN_POSITION = 0.4;

/**
 * Mede o quanto a distância entre os pés varia na janela recente. Ficar com as
 * pernas paradas (abertas ou fechadas) não gera pontuação: é preciso abrir e
 * fechar de fato. Também informa a posição atual (fechada ↔ aberta) dentro da
 * janela para reconhecer o pouso com as pernas abertas.
 */
export class LegAnalyzer {
  private history: LegSample[] = [];
  private smoothed: number | null = null;
  private lastFeatures: LegFeatures = emptyLegFeatures(0);

  reset(): void {
    this.history = [];
    this.smoothed = null;
    this.lastFeatures = emptyLegFeatures(0);
  }

  add(spread: number | null | undefined, now: number): LegFeatures {
    if (spread === null || spread === undefined || !Number.isFinite(spread)) {
      return this.decay(now);
    }

    this.smoothed =
      this.smoothed === null
        ? spread
        : this.smoothed + SMOOTHING * (spread - this.smoothed);
    const smoothed = this.smoothed;

    this.history.push({ t: now, spread: smoothed });
    const cutoff = now - WINDOW_MS;
    while (this.history.length > 0 && this.history[0].t < cutoff) {
      this.history.shift();
    }

    const window = this.history;
    const duration =
      window.length > 1 ? window[window.length - 1].t - window[0].t : 0;

    if (window.length < MIN_SAMPLES || duration < MIN_WINDOW_MS) {
      const features: LegFeatures = {
        timestamp: now,
        spread: smoothed,
        range: 0,
        min: smoothed,
        max: smoothed,
        position: 0,
        activity: 0,
        score: 0,
        windowMs: duration,
      };
      this.lastFeatures = features;
      return features;
    }

    let min = window[0].spread;
    let max = window[0].spread;
    for (let i = 1; i < window.length; i += 1) {
      const value = window[i].spread;
      if (value < min) min = value;
      if (value > max) max = value;
    }
    const range = Math.max(0, max - min);
    const position =
      range > 0.05 ? clamp((smoothed - min) / range, 0, 1) : 0.5;
    const activity = clamp(range / 0.6, 0, 1);
    const score = clamp((range - 0.04) / 0.36, 0, 1);

    const features: LegFeatures = {
      timestamp: now,
      spread: smoothed,
      range,
      min,
      max,
      position,
      activity,
      score,
      windowMs: duration,
    };
    this.lastFeatures = features;
    return features;
  }

  getLast(): LegFeatures {
    return this.lastFeatures;
  }

  private decay(now: number): LegFeatures {
    const previous = this.lastFeatures;
    const features: LegFeatures = {
      ...previous,
      timestamp: now,
      range: previous.range * 0.9,
      activity: previous.activity * 0.9,
      score: previous.score * 0.85,
    };
    this.lastFeatures = features;
    return features;
  }
}

export function emptyLegFeatures(timestamp: number): LegFeatures {
  return {
    timestamp,
    spread: 0,
    range: 0,
    min: 0,
    max: 0,
    position: 0,
    activity: 0,
    score: 0,
    windowMs: 0,
  };
}
