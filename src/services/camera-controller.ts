import type { CameraFacing, CameraQuality } from '../types';
import { getDeviceTier } from '../utils/platform';
import { CameraError, mapCameraError } from './camera-errors';

export interface CameraTrackInfo {
  width: number;
  height: number;
  frameRate: number;
  facing: CameraFacing;
  label: string;
}

interface ResolutionPreset {
  width: number;
  height: number;
  frameRate: number;
}

function resolvePreset(quality: CameraQuality): ResolutionPreset {
  if (quality === 'performance') {
    return { width: 640, height: 480, frameRate: 30 };
  }
  if (quality === 'balanced') {
    return { width: 960, height: 540, frameRate: 30 };
  }
  const tier = getDeviceTier();
  if (tier === 'low') return { width: 640, height: 480, frameRate: 30 };
  // 960×540 já é mais que suficiente para o Pose Landmarker e reduz o custo
  // de upload de textura/GPU em relação a 720p, diminuindo a latência.
  return { width: 960, height: 540, frameRate: 30 };
}

/**
 * Controla exclusivamente o ciclo de vida do stream de câmera.
 * Todo stream anterior é encerrado e todas as faixas são liberadas antes de
 * solicitar uma nova câmera.
 */
export class CameraController {
  private readonly video: HTMLVideoElement;
  private stream: MediaStream | null = null;
  private requestId = 0;
  private trackInfo: CameraTrackInfo | null = null;
  private interruptedHandler: (() => void) | null = null;
  private handleTrackEnded = (): void => {
    this.interruptedHandler?.();
  };

  constructor(video: HTMLVideoElement) {
    this.video = video;
  }

  onInterrupted(handler: (() => void) | null): void {
    this.interruptedHandler = handler;
  }

  getStream(): MediaStream | null {
    return this.stream;
  }

  getTrackInfo(): CameraTrackInfo | null {
    return this.trackInfo;
  }

  async start(
    facing: CameraFacing,
    quality: CameraQuality = 'auto',
  ): Promise<CameraTrackInfo> {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      if (typeof window !== 'undefined' && !window.isSecureContext) {
        throw new CameraError(
          'insecure-context',
          'A câmera só funciona em HTTPS ou localhost. Abra o app por uma conexão segura.',
          false,
        );
      }
      throw new CameraError(
        'unsupported',
        'Este navegador não oferece acesso à câmera.',
        false,
      );
    }

    const requestId = ++this.requestId;
    this.stopInternal(false);

    const preset = resolvePreset(quality);
    const constraints: MediaStreamConstraints = {
      audio: false,
      video: {
        facingMode: { ideal: facing },
        width: { ideal: preset.width },
        height: { ideal: preset.height },
        frameRate: { ideal: preset.frameRate, max: preset.frameRate },
      },
    };

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (error) {
      if (requestId !== this.requestId) {
        throw new CameraError('aborted', 'Solicitação de câmera substituída.');
      }
      throw mapCameraError(error);
    }

    if (requestId !== this.requestId) {
      stream.getTracks().forEach((track) => track.stop());
      throw new CameraError('aborted', 'Solicitação de câmera substituída.');
    }

    this.stream = stream;
    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', this.handleTrackEnded);
    }

    this.video.srcObject = stream;
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('playsinline', 'true');
    this.video.setAttribute('webkit-playsinline', 'true');

    try {
      await this.video.play();
    } catch (error) {
      if (requestId === this.requestId) {
        this.stopInternal(false);
      }
      throw new CameraError(
        'aborted',
        'Não foi possível iniciar a pré-visualização da câmera.',
      );
    }

    if (requestId !== this.requestId) {
      throw new CameraError('aborted', 'Solicitação de câmera substituída.');
    }

    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings?.() ?? {};
    const actualFacing: CameraFacing =
      settings.facingMode === 'environment' ? 'environment' : facing;

    this.trackInfo = {
      width: settings.width ?? this.video.videoWidth ?? preset.width,
      height: settings.height ?? this.video.videoHeight ?? preset.height,
      frameRate: settings.frameRate ?? preset.frameRate,
      facing: actualFacing,
      label: track?.label ?? 'Câmera',
    };

    return this.trackInfo;
  }

  async switch(
    facing: CameraFacing,
    quality: CameraQuality = 'auto',
  ): Promise<CameraTrackInfo> {
    // Ordem explícita: interromper stream antigo, liberar faixas, solicitar nova.
    this.stop();
    return this.start(facing, quality);
  }

  stop(): void {
    this.requestId += 1;
    this.stopInternal(true);
  }

  private stopInternal(clearVideo: boolean): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.removeEventListener('ended', this.handleTrackEnded);
        try {
          track.stop();
        } catch {
          // Faixa já encerrada.
        }
      }
    }
    this.stream = null;
    this.trackInfo = null;
    if (clearVideo) {
      try {
        this.video.pause();
      } catch {
        // Ignora.
      }
      this.video.srcObject = null;
    }
  }
}
