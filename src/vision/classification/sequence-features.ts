import type { ArmFeatures, BodyFeatures, ExerciseMode } from '../../types';
import { clamp } from '../../utils/math';

export const SEQUENCE_LENGTH = 24;
export const SEQUENCE_FEATURES = 8;

export interface SequenceFrame {
  timestamp: number;
  body: BodyFeatures;
  arm: ArmFeatures | null;
}

export interface TrainingSample {
  id: string;
  mode: ExerciseMode;
  label: 'valid' | 'invalid';
  createdAt: string;
  frames: number[][];
}

/**
 * Vetor de características por frame. Mantido pequeno para permitir modelos
 * leves executados no dispositivo.
 */
export function extractSequenceVector(
  body: BodyFeatures,
  arm: ArmFeatures | null,
): number[] {
  return [
    clamp(body.hipVelocity / 4, -1, 1),
    clamp(body.footClearance / 0.2, -1, 2),
    clamp((body.legSpread ?? 0) / 2.5, 0, 2),
    clamp(body.confidence, 0, 1),
    clamp(arm?.activity ?? 0, 0, 1),
    clamp(arm?.circularity ?? 0, 0, 1),
    clamp(arm?.score ?? 0, 0, 1),
    clamp(arm?.symmetry ?? 0, 0, 1),
  ];
}

export function buildSequence(
  frames: Array<{ body: BodyFeatures; arm: ArmFeatures | null }>,
  length = SEQUENCE_LENGTH,
): number[][] {
  const vectors = frames.map((frame) => extractSequenceVector(frame.body, frame.arm));
  if (vectors.length >= length) {
    return vectors.slice(vectors.length - length);
  }
  const padding = Array.from({ length: length - vectors.length }, () =>
    new Array<number>(SEQUENCE_FEATURES).fill(0),
  );
  return [...padding, ...vectors];
}
