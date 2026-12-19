import {
  FilesetResolver,
  PoseLandmarker,
  type NormalizedLandmark as MpNormalizedLandmark,
} from '@mediapipe/tasks-vision';
import type { NormalizedLandmark, WorldLandmark } from '../../types';
import { VISION_ASSETS } from '../model-assets';

let filesetPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;

async function getFileset() {
  if (!filesetPromise) {
    filesetPromise = FilesetResolver.forVisionTasks(VISION_ASSETS.wasm());
  }
  return filesetPromise;
}

export interface PoseDetection {
  landmarks: NormalizedLandmark[];
  worldLandmarks: WorldLandmark[];
  raw: MpNormalizedLandmark[];
}

export class PoseEngine {
  private landmarker: PoseLandmarker | null = null;
  private delegate: 'GPU' | 'CPU' = 'CPU';
  private lastTimestamp = 0;

  static async create(): Promise<PoseEngine> {
    const engine = new PoseEngine();
    await engine.init();
    return engine;
  }

  private async init(): Promise<void> {
    const fileset = await getFileset();
    const options = {
      baseOptions: {
        modelAssetPath: VISION_ASSETS.poseModel(),
        delegate: 'GPU' as const,
      },
      runningMode: 'VIDEO' as const,
      numPoses: 1,
      // Limiares um pouco mais baixos mantêm o rastreio durante borrão de
      // movimento em saltos rápidos.
      minPoseDetectionConfidence: 0.4,
      minPosePresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
      outputSegmentationMasks: false,
    };

    try {
      this.landmarker = await PoseLandmarker.createFromOptions(fileset, options);
      this.delegate = 'GPU';
    } catch (gpuError) {
      console.warn('[JumpVision] Pose GPU indisponível, usando CPU.', gpuError);
      this.landmarker = await PoseLandmarker.createFromOptions(fileset, {
        ...options,
        baseOptions: {
          modelAssetPath: VISION_ASSETS.poseModel(),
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

  detect(video: HTMLVideoElement, timestamp: number): PoseDetection | null {
    if (!this.landmarker) return null;
    if (video.readyState < 2 || video.videoWidth === 0) return null;

    let safeTimestamp = Math.max(timestamp, this.lastTimestamp + 1);
    if (!Number.isFinite(safeTimestamp)) safeTimestamp = performance.now();
    this.lastTimestamp = safeTimestamp;

    try {
      const result = this.landmarker.detectForVideo(video, safeTimestamp);
      if (!result.landmarks || result.landmarks.length === 0) return null;
      const raw = result.landmarks[0] as MpNormalizedLandmark[];
      return {
        landmarks: raw.map((landmark) => ({
          x: landmark.x,
          y: landmark.y,
          z: landmark.z,
          visibility: landmark.visibility,
          presence: landmark.presence,
        })),
        // World landmarks não são usados pelo motor; evitam 33 alocações/frame.
        worldLandmarks: [],
        raw,
      };
    } catch (error) {
      console.warn('[JumpVision] Falha ao processar pose.', error);
      return null;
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
