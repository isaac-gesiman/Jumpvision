import { assetUrl } from '../model-assets';

// OpenCV.js não fornece tipos oficiais; usamos uma superfície mínima e
// isolamos a integração opcional neste módulo.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cv = any;

let loadPromise: Promise<Cv> | null = null;

export function loadOpenCv(): Promise<Cv> {
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<Cv>((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('OpenCV.js requer navegador.'));
      return;
    }
    if (window.cv) {
      resolveWhenReady(window.cv).then(resolve).catch(reject);
      return;
    }
    const script = document.createElement('script');
    script.async = true;
    script.src = assetUrl('vendor/opencv.js');
    script.onload = () => {
      resolveWhenReady(window.cv).then(resolve).catch(reject);
    };
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('Não foi possível carregar o OpenCV.js local.'));
    };
    document.head.appendChild(script);
  });
  return loadPromise;
}

async function resolveWhenReady(cvValue: unknown): Promise<Cv> {
  if (!cvValue) throw new Error('OpenCV.js não inicializado.');
  // Builds recentes podem expor uma factory assíncrona.
  const maybeFactory = cvValue as { Mat?: unknown; then?: unknown };
  if (typeof cvValue === 'function' && !maybeFactory.Mat) {
    const instance = await (cvValue as () => Promise<Cv>)();
    return waitForRuntime(instance);
  }
  if (!maybeFactory.Mat && typeof maybeFactory.then === 'function') {
    const instance = await (cvValue as Promise<Cv>);
    return waitForRuntime(instance);
  }
  return waitForRuntime(cvValue as Cv);
}

function waitForRuntime(cv: Cv): Promise<Cv> {
  if (cv && cv.Mat) return Promise.resolve(cv);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(
      () => reject(new Error('Tempo esgotado ao iniciar o OpenCV.js.')),
      20000,
    );
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (cv as any).onRuntimeInitialized = () => {
        window.clearTimeout(timeout);
        resolve(cv as Cv);
      };
    } catch (error) {
      window.clearTimeout(timeout);
      reject(error);
    }
  });
}

export interface MotionAnalysis {
  timestamp: number;
  lowerBodyMotion: number;
  fullFrameMotion: number;
  brightness: number;
}

/**
 * Análise complementar de imagem com OpenCV.js: diferença entre frames em
 * baixa resolução para estimar energia de movimento. Não identifica a corda e
 * não participa sozinha da contagem de repetições.
 */
export class OpenCvMotionAnalyzer {
  private cv: Cv | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private previousGray: Cv | null = null;
  private lastAt = 0;
  private intervalMs = 240;
  private lastResult: MotionAnalysis | null = null;

  async init(): Promise<void> {
    this.cv = await loadOpenCv();
  }

  isReady(): boolean {
    return this.cv !== null;
  }

  getLast(): MotionAnalysis | null {
    return this.lastResult;
  }

  analyze(video: HTMLVideoElement, now: number): MotionAnalysis | null {
    if (!this.cv || video.readyState < 2 || video.videoWidth === 0) return this.lastResult;
    if (now - this.lastAt < this.intervalMs) return this.lastResult;

    try {
      if (!this.canvas) {
        this.canvas = document.createElement('canvas');
        this.canvas.width = 160;
        this.canvas.height = 120;
        this.context = this.canvas.getContext('2d', { willReadFrequently: true });
      }
      if (!this.context || !this.canvas) return this.lastResult;
      this.lastAt = now;

      this.context.drawImage(video, 0, 0, this.canvas.width, this.canvas.height);
      const cv = this.cv;
      const rgba = cv.imread(this.canvas);
      const gray = new cv.Mat();
      cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
      rgba.delete();

      let lowerMotion = 0;
      let fullMotion = 0;

      if (this.previousGray) {
        const diff = new cv.Mat();
        const binary = new cv.Mat();
        cv.absdiff(this.previousGray, gray, diff);
        cv.threshold(diff, binary, 22, 255, cv.THRESH_BINARY);

        const total = binary.rows * binary.cols;
        fullMotion = cv.countNonZero(binary) / total;

        const startRow = Math.floor(binary.rows * 0.5);
        const roi = binary.roi(
          new cv.Rect(0, startRow, binary.cols, binary.rows - startRow),
        );
        const roiTotal = roi.rows * roi.cols;
        lowerMotion = roiTotal > 0 ? cv.countNonZero(roi) / roiTotal : 0;
        roi.delete();
        diff.delete();
        binary.delete();
        this.previousGray.delete();
      }

      this.previousGray = gray;

      // Brilho aproximado a partir da imagem em tons de cinza.
      let brightness = 0;
      try {
        brightness = cv.mean(gray)[0] / 255;
      } catch {
        brightness = 0.5;
      }

      this.lastResult = {
        timestamp: now,
        lowerBodyMotion: clamp01(lowerMotion * 2.4),
        fullFrameMotion: clamp01(fullMotion * 2.2),
        brightness,
      };
    } catch (error) {
      console.warn('[JumpVision] OpenCV motion falhou.', error);
    }

    return this.lastResult;
  }

  dispose(): void {
    try {
      this.previousGray?.delete();
    } catch {
      // Ignora.
    }
    this.previousGray = null;
    this.lastResult = null;
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
