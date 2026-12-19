import {
  FilesetResolver,
  HandLandmarker,
  type NormalizedLandmark as MpNormalizedLandmark,
} from '@mediapipe/tasks-vision';
import type { HandObservation, NormalizedLandmark } from '../../types';
import { VISION_ASSETS } from '../model-assets';

let filesetPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;

async function getFileset() {
  if (!filesetPromise) {
    filesetPromise = FilesetResolver.forVisionTasks(VISION_ASSETS.wasm());
  }
  return filesetPromise;
}

export class HandEngine {
  private landmarker: HandLandmarker | null = null;
  private delegate: 'GPU' | 'CPU' = 'CPU';
  private lastTimestamp = 0;

  static async create(): Promise<HandEngine> {
    const engine = new HandEngine();
    await engine.init();
    return engine;
  }

  private async init(): Promise<void> {
    const fileset = await getFileset();
    const options = {
      baseOptions: {
        modelAssetPath: VISION_ASSETS.handModel(),
        delegate: 'GPU' as const,
      },
      runningMode: 'VIDEO' as const,
      numHands: 2,
      minHandDetectionConfidence: 0.4,
      minHandPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    };

    try {
      this.landmarker = await HandLandmarker.createFromOptions(fileset, options);
      this.delegate = 'GPU';
    } catch (gpuError) {
      console.warn('[JumpVision] Hands GPU indisponível, usando CPU.', gpuError);
      this.landmarker = await HandLandmarker.createFromOptions(fileset, {
        ...options,
        baseOptions: {
          modelAssetPath: VISION_ASSETS.handModel(),
          delegate: 'CPU' as const,
        },
      });
      this.delegate = 'CPU';
    }
  }

  getDelegate(): 'GPU' | 'CPU' {
    return this.delegate;
  }

  isReady(): boolean {
    return this.landmarker !== null;
  }

  detect(video: HTMLVideoElement, timestamp: number): HandObservation[] {
    if (!this.landmarker) return [];
    if (video.readyState < 2 || video.videoWidth === 0) return [];

    let safeTimestamp = Math.max(timestamp, this.lastTimestamp + 1);
    if (!Number.isFinite(safeTimestamp)) safeTimestamp = performance.now();
    this.lastTimestamp = safeTimestamp;

    try {
      const result = this.landmarker.detectForVideo(video, safeTimestamp);
      if (!result.landmarks || result.landmarks.length === 0) return [];

      return result.landmarks.map((hand, index) => {
        const raw = hand as MpNormalizedLandmark[];
        const category = result.handedness?.[index]?.[0];
        const label = category?.categoryName?.toLowerCase();
        const handedness: HandObservation['handedness'] =
          label === 'left' ? 'left' : label === 'right' ? 'right' : 'unknown';
        const landmarks: NormalizedLandmark[] = raw.map((landmark) => ({
          x: landmark.x,
          y: landmark.y,
          z: landmark.z,
          visibility: landmark.visibility,
        }));
        const score = category?.score ?? 0.6;
        return {
          timestamp: safeTimestamp,
          landmarks,
          handedness,
          score,
        };
      });
    } catch (error) {
      console.warn('[JumpVision] Falha ao processar mãos.', error);
      return [];
    }
  }

  close(): void {
    try {
      this.landmarker?.close();
    } catch {
      // Ignora erros de encerramento do WASM.
    }
    this.landmarker = null;
  }
}
