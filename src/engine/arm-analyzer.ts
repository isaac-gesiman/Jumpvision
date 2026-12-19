import type { ArmFeatures, NormalizedLandmark } from '../types';
import { clamp, mean, normalizeAngleDelta } from '../utils/math';

interface ArmSample {
  t: number;
  leftX: number | null;
  leftY: number | null;
  rightX: number | null;
  rightY: number | null;
  handPresence: number;
}

interface SideResult {
  amplitude: number;
  activity: number;
  circularity: number;
  opening: number;
  consistency: number;
  samples: number;
}

// Janela curta para reagir a giros rápidos sem esperar 1,5 s de histórico.
const WINDOW_MS = 1000;
const PEAK_WINDOW_MS = 900;
const MIN_WINDOW_MS = 180;
const MIN_SAMPLES = 4;

/**
 * Analisa a trajetória dos pulsos em relação ao centro dos ombros.
 * Movimentos circulares produzem giro angular consistente ao redor do centro
 * da trajetória; oscilações lineares (subir/descer) têm baixa consistência.
 */
export class ArmAnalyzer {
  private history: ArmSample[] = [];
  private scoreHistory: Array<{ t: number; score: number }> = [];
  private lastFeatures: ArmFeatures = emptyArmFeatures(0);

  reset(): void {
    this.history = [];
    this.scoreHistory = [];
    this.lastFeatures = emptyArmFeatures(0);
  }

  add(
    landmarks: NormalizedLandmark[] | null,
    handPresence: number,
    now: number,
    bodyScale: number,
  ): ArmFeatures {
    if (!landmarks || bodyScale < 0.025) {
      return this.decay(now, handPresence);
    }

    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftWrist = landmarks[15];
    const rightWrist = landmarks[16];

    if (!leftShoulder || !rightShoulder || !leftWrist || !rightWrist) {
      return this.decay(now, handPresence);
    }

    const shoulderCenterX = (leftShoulder.x + rightShoulder.x) / 2;
    const shoulderCenterY = (leftShoulder.y + rightShoulder.y) / 2;

    const leftVisible =
      (leftWrist.visibility ?? 1) > 0.35 && (leftShoulder.visibility ?? 1) > 0.3;
    const rightVisible =
      (rightWrist.visibility ?? 1) > 0.35 &&
      (rightShoulder.visibility ?? 1) > 0.3;

    const sample: ArmSample = {
      t: now,
      leftX: leftVisible ? (leftWrist.x - shoulderCenterX) / bodyScale : null,
      leftY: leftVisible ? (leftWrist.y - shoulderCenterY) / bodyScale : null,
      rightX: rightVisible
        ? (rightWrist.x - shoulderCenterX) / bodyScale
        : null,
      rightY: rightVisible
        ? (rightWrist.y - shoulderCenterY) / bodyScale
        : null,
      handPresence: clamp(handPresence, 0, 1),
    };

    this.history.push(sample);
    this.prune(now);

    const features = this.compute(now, handPresence);
    this.lastFeatures = features;
    this.scoreHistory.push({ t: now, score: features.score });
    this.pruneScores(now);
    return features;
  }

  getLast(): ArmFeatures {
    return this.lastFeatures;
  }

  private decay(now: number, handPresence: number): ArmFeatures {
    const previous = this.lastFeatures;
    const features: ArmFeatures = {
      ...previous,
      timestamp: now,
      score: previous.score * 0.85,
      peakScore: this.getPeakScore(now) * 0.9,
      handPresence: clamp(handPresence, 0, 1),
    };
    this.lastFeatures = features;
    return features;
  }

  private prune(now: number): void {
    const cutoff = now - WINDOW_MS;
    while (this.history.length > 0 && this.history[0].t < cutoff) {
      this.history.shift();
    }
  }

  private pruneScores(now: number): void {
    const cutoff = now - PEAK_WINDOW_MS;
    while (this.scoreHistory.length > 0 && this.scoreHistory[0].t < cutoff) {
      this.scoreHistory.shift();
    }
  }

  private getPeakScore(now: number): number {
    this.pruneScores(now);
    if (this.scoreHistory.length === 0) return 0;
    return Math.max(...this.scoreHistory.map((entry) => entry.score));
  }

  private compute(now: number, handPresence: number): ArmFeatures {
    const window = this.history;
    const duration = window.length > 1 ? window[window.length - 1].t - window[0].t : 0;
    const latest = window[window.length - 1];
    const instant = latest ? computeInstantArmPose(latest, window) : EMPTY_INSTANT;

    if (window.length < MIN_SAMPLES || duration < MIN_WINDOW_MS) {
      return {
        timestamp: now,
        activity: 0,
        circularity: 0,
        opening: 0,
        symmetry: 0,
        handPresence,
        score: 0,
        peakScore: this.getPeakScore(now),
        leftAmplitude: 0,
        rightAmplitude: 0,
        directionConsistency: 0,
        windowMs: duration,
        ...instant,
      };
    }

    const leftPoints = window
      .filter((sample) => sample.leftX !== null && sample.leftY !== null)
      .map((sample) => ({ x: sample.leftX as number, y: sample.leftY as number }));
    const rightPoints = window
      .filter((sample) => sample.rightX !== null && sample.rightY !== null)
      .map((sample) => ({ x: sample.rightX as number, y: sample.rightY as number }));

    const left = analyzeSide(leftPoints);
    const right = analyzeSide(rightPoints);

    const sides = [left, right].filter((side) => side.samples >= MIN_SAMPLES);
    if (sides.length === 0) {
      return {
        timestamp: now,
        activity: 0,
        circularity: 0,
        opening: 0,
        symmetry: 0,
        handPresence,
        score: 0,
        peakScore: this.getPeakScore(now),
        leftAmplitude: 0,
        rightAmplitude: 0,
        directionConsistency: 0,
        windowMs: duration,
        ...instant,
      };
    }

    // O melhor lado pode ser diferente para o gesto circular (corda) e para a
    // abertura lateral dos braços; avaliamos os dois separadamente.
    const bestCircular = sides.reduce((current, side) =>
      side.circularity + side.activity > current.circularity + current.activity
        ? side
        : current,
    );
    const bestOpening = sides.reduce((current, side) =>
      side.opening + side.activity > current.opening + current.activity
        ? side
        : current,
    );
    const avgAmplitude = mean(sides.map((side) => side.amplitude));
    const symmetry =
      left.samples >= MIN_SAMPLES && right.samples >= MIN_SAMPLES
        ? clamp(
            1 -
              Math.abs(left.amplitude - right.amplitude) /
                Math.max(left.amplitude, right.amplitude, 0.001),
            0,
            1,
          )
        : 0;

    const activity = clamp(
      (bestCircular.activity * 0.65 + avgAmplitude * 0.35),
      0,
      1,
    );
    const circularity = clamp(bestCircular.circularity, 0, 1);
    const opening = clamp(bestOpening.opening, 0, 1);
    const handFactor = clamp(handPresence, 0, 1);
    const orientationBonus = sides.length === 2 ? 0.04 : 0;
    const ropeScore = clamp(
      0.5 * circularity + 0.4 * activity + 0.1 * handFactor + orientationBonus,
      0,
      1,
    );
    // Abrir/fechar os braços lateralmente: movimento 2D com deslocamento
    // horizontal claro, mesmo sem formar um círculo.
    const openingScore = clamp(
      opening * 0.65 + activity * 0.25 + handFactor * 0.1 + orientationBonus,
      0,
      1,
    );
    const score = Math.max(ropeScore, openingScore);

    return {
      timestamp: now,
      activity,
      circularity,
      opening,
      symmetry,
      handPresence: handFactor,
      score,
      peakScore: Math.max(score, this.getPeakScore(now)),
      leftAmplitude: left.amplitude,
      rightAmplitude: right.amplitude,
      directionConsistency: bestCircular.consistency,
      windowMs: duration,
      ...instant,
    };
  }
}

const EMPTY_INSTANT = {
  elevation: -1,
  peakElevation: -1,
  wristSpread: 0,
  armsOverhead: false,
  armsDown: false,
};

function sampleElevation(sample: ArmSample): number | null {
  const ys: number[] = [];
  if (sample.leftY !== null) ys.push(-sample.leftY);
  if (sample.rightY !== null) ys.push(-sample.rightY);
  if (ys.length === 0) return null;
  return mean(ys);
}

function computeInstantArmPose(latest: ArmSample, window: ArmSample[]) {
  const currentElevation = sampleElevation(latest);
  const elevations = window
    .map(sampleElevation)
    .filter((value): value is number => value !== null);
  const peakElevation = elevations.length > 0 ? Math.max(...elevations) : -1;

  let wristSpread = 0;
  if (latest.leftX !== null && latest.rightX !== null) {
    wristSpread = Math.abs(latest.rightX - latest.leftX);
  } else if (latest.leftX !== null) {
    wristSpread = Math.abs(latest.leftX) * 2;
  } else if (latest.rightX !== null) {
    wristSpread = Math.abs(latest.rightX) * 2;
  }

  const elevation = currentElevation ?? -1;
  // Acima da linha dos ombros (tolerância de -0,05 escala de tronco para ruído/inclinação).
  const armsOverhead = currentElevation !== null && elevation >= -0.05;
  // Abaixados próximos ao tronco/quadris (pelo menos 0,35 escala de tronco abaixo dos ombros).
  const armsDown = currentElevation !== null && elevation <= -0.35;

  return {
    elevation,
    peakElevation,
    wristSpread,
    armsOverhead,
    armsDown,
  };
}

function analyzeSide(points: Array<{ x: number; y: number }>): SideResult {
  if (points.length < MIN_SAMPLES) {
    return {
      amplitude: 0,
      activity: 0,
      circularity: 0,
      opening: 0,
      consistency: 0,
      samples: points.length,
    };
  }

  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const rangeX = Math.max(...xs) - Math.min(...xs);
  const rangeY = Math.max(...ys) - Math.min(...ys);
  const amplitude = clamp((rangeX + rangeY) / 1.15, 0, 1);
  const activity = clamp((rangeX + rangeY) / 0.95, 0, 1);
  // Abertura lateral: o quanto o punho percorre horizontalmente afastando-se /
  // aproximando-se do centro do corpo. Subir/descer o braço (rangeX ~ 0) não conta.
  const opening = clamp(rangeX / 0.7, 0, 1);

  // Um movimento circular/elíptico real varia nas duas dimensões. Oscilações
  // puramente verticais ou horizontais de um braço não formam círculo; a
  // horizontal ainda pode ser validada como abertura lateral no classificador.
  const dominantRange = Math.max(rangeX, rangeY);
  const axisRatio = dominantRange > 0 ? Math.min(rangeX, rangeY) / dominantRange : 0;
  if (axisRatio < 0.08) {
    return {
      amplitude,
      activity,
      circularity: 0,
      opening,
      consistency: 0,
      samples: points.length,
    };
  }

  const cx = mean(xs);
  const cy = mean(ys);
  let previousAngle: number | null = null;
  let signedSum = 0;
  let absoluteSum = 0;

  for (const point of points) {
    const dx = point.x - cx;
    const dy = point.y - cy;
    if (Math.hypot(dx, dy) < 0.02) continue;
    const angle = Math.atan2(dy, dx);
    if (previousAngle !== null) {
      const delta = normalizeAngleDelta(angle - previousAngle);
      signedSum += delta;
      absoluteSum += Math.abs(delta);
    }
    previousAngle = angle;
  }

  const consistency = absoluteSum > 0 ? Math.abs(signedSum) / absoluteSum : 0;
  const rotations = absoluteSum / (Math.PI * 2);
  const shapeFactor = clamp(axisRatio / 0.22, 0, 1);
  const circularity = clamp(rotations / 0.7, 0, 1) * consistency * shapeFactor;

  return {
    amplitude,
    activity,
    circularity,
    opening,
    consistency,
    samples: points.length,
  };
}

export function emptyArmFeatures(timestamp: number): ArmFeatures {
  return {
    timestamp,
    activity: 0,
    circularity: 0,
    opening: 0,
    symmetry: 0,
    handPresence: 0,
    score: 0,
    peakScore: 0,
    leftAmplitude: 0,
    rightAmplitude: 0,
    directionConsistency: 0,
    windowMs: 0,
  };
}
