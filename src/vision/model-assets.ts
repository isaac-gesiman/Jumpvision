export function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${path.replace(/^\/+/, '')}`;
}

export const VISION_ASSETS = {
  wasm: () => assetUrl('wasm'),
  poseModel: () => assetUrl('models/pose_landmarker_lite.task'),
  handModel: () => assetUrl('models/hand_landmarker.task'),
} as const;
