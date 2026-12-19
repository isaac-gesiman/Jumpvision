import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type {
  ExerciseMode,
  HandObservation,
  NormalizedLandmark,
  VisionEngineState,
  VisionFrame,
} from '../types';
import { ArmAnalyzer } from '../engine/arm-analyzer';
import {
  BrightnessSampler,
  LandmarkSmoother,
  computeBodyFeatures,
  computeHandPresence,
} from '../vision/features';
import { HandEngine } from '../vision/hands/hand-engine';
import { OpenCvMotionAnalyzer } from '../vision/opencv/opencv-motion';
import { PoseEngine } from '../vision/pose/pose-engine';

interface UseVisionEngineOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  enabled: boolean;
  mode: ExerciseMode;
  targetFps: number;
  showSkeleton: boolean;
  mirror: boolean;
  enableHands: boolean;
  openCvMotion?: boolean;
  onFrame?: (frame: VisionFrame) => void;
}

interface UseVisionEngineResult {
  state: VisionEngineState;
  resetTracking: () => void;
  hasMotionAnalysis: boolean;
}

const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [27, 29],
  [27, 31],
  [29, 31],
  [24, 26],
  [26, 28],
  [28, 30],
  [28, 32],
  [30, 32],
  [15, 17],
  [15, 19],
  [15, 21],
  [16, 18],
  [16, 20],
  [16, 22],
];

const EMPHASIZED_JOINTS = new Set([11, 12, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32]);
const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
];

const INITIAL_STATE: VisionEngineState = {
  status: 'idle',
  error: null,
  delegate: null,
  poseReady: false,
  handsReady: false,
  fps: 0,
};

export function useVisionEngine({
  videoRef,
  canvasRef,
  enabled,
  mode,
  targetFps,
  showSkeleton,
  mirror,
  enableHands,
  openCvMotion = false,
  onFrame,
}: UseVisionEngineOptions): UseVisionEngineResult {
  const [state, setState] = useState<VisionEngineState>(INITIAL_STATE);
  const [hasMotionAnalysis, setHasMotionAnalysis] = useState(false);

  const onFrameRef = useRef(onFrame);
  const showSkeletonRef = useRef(showSkeleton);
  const mirrorRef = useRef(mirror);
  const targetFpsRef = useRef(targetFps);
  const modeRef = useRef(mode);
  const smootherRef = useRef(new LandmarkSmoother());
  const armAnalyzerRef = useRef(new ArmAnalyzer());
  const brightnessRef = useRef(new BrightnessSampler());
  const poseEngineRef = useRef<PoseEngine | null>(null);
  const handEngineRef = useRef<HandEngine | null>(null);
  const motionAnalyzerRef = useRef<OpenCvMotionAnalyzer | null>(null);
  const lastBodyRef = useRef<ReturnType<typeof computeBodyFeatures>>(null);
  const lastHandsRef = useRef<HandObservation[]>([]);
  const lastHandAtRef = useRef(0);
  const lastPoseAtRef = useRef(0);
  const resetSignalRef = useRef(0);

  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);
  useEffect(() => {
    showSkeletonRef.current = showSkeleton;
  }, [showSkeleton]);
  useEffect(() => {
    mirrorRef.current = mirror;
  }, [mirror]);
  useEffect(() => {
    targetFpsRef.current = targetFps;
  }, [targetFps]);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    resetSignalRef.current += 1;
    smootherRef.current.reset();
    armAnalyzerRef.current.reset();
    lastBodyRef.current = null;
    lastHandsRef.current = [];
    lastHandAtRef.current = 0;
    lastPoseAtRef.current = 0;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [mode, canvasRef]);

  const resetTracking = useCallback(() => {
    resetSignalRef.current += 1;
    smootherRef.current.reset();
    armAnalyzerRef.current.reset();
    lastBodyRef.current = null;
    lastHandsRef.current = [];
    lastHandAtRef.current = 0;
    lastPoseAtRef.current = 0;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
  }, [canvasRef]);

  useEffect(() => {
    if (!enabled) {
      setState(INITIAL_STATE);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let videoFrameHandle = 0;
    let lastProcessAt = 0;
    let fpsWindowStart = performance.now();
    let fpsFrames = 0;
    let lastStatePush = 0;
    let canvasHasContent = false;
    let openCvRequested = false;
    let processedFrames = 0;
    let lastWatchdogFrames = 0;
    let useVideoCallbacks = true;
    let watchdogId = 0;

    setState((current) => ({
      ...current,
      status: 'loading',
      error: null,
      poseReady: false,
      handsReady: false,
    }));

    const boot = async () => {
      try {
        // Carregamento sequencial evita disputa por contexto GPU em aparelhos
        // intermediários. O Pose é obrigatório; o Hand tem fallback degradado.
        const poseEngine = await PoseEngine.create();
        let handEngine: HandEngine | null = null;
        if (enableHands) {
          handEngine = await HandEngine.create().catch((error) => {
            console.warn('[JumpVision] Hand Landmarker indisponível.', error);
            return null;
          });
        }

        if (cancelled) {
          poseEngine.close();
          handEngine?.close();
          return;
        }

        poseEngineRef.current = poseEngine;
        handEngineRef.current = handEngine;
        setState({
          status: 'ready',
          error: null,
          delegate: poseEngine.getDelegate(),
          poseReady: true,
          handsReady: handEngine !== null,
          fps: 0,
        });

        const processFrame = () => {
          if (cancelled) return;

          const video = videoRef.current;
          const poseEngineInstance = poseEngineRef.current;
          if (!video || !poseEngineInstance) return;
          if (video.readyState < 2 || video.videoWidth === 0) return;

          const now = performance.now();
          const targetFps = Math.max(8, targetFpsRef.current);
          const frameInterval = 1000 / targetFps;
          // Tolerância de ~10% evita pular frames quando o callback do vídeo
          // chega alguns décimos de ms antes do intervalo nominal.
          if (now - lastProcessAt < frameInterval * 0.9) return;
          lastProcessAt = now;

          const pose = poseEngineInstance.detect(video, now);
          const brightness = brightnessRef.current.sample(video, now);

          let hands = lastHandsRef.current;
          const handEngine = handEngineRef.current;
          // Mãos são opcionais (desligadas por padrão): o Pose já fornece os
          // pulsos usados no Pula Chinelo. Quando ativadas, rodam em taxa menor.
          const handInterval = 1000 / Math.max(6, targetFps * 0.55);
          if (handEngine && now - lastHandAtRef.current >= handInterval) {
            hands = handEngine.detect(video, now);
            lastHandsRef.current = hands;
            lastHandAtRef.current = now;
          } else if (now - lastHandAtRef.current > 320) {
            hands = [];
            lastHandsRef.current = hands;
          }

          let body = null;
          let arm = null;
          let smoothedLandmarks: NormalizedLandmark[] | null = null;

          if (pose) {
            smoothedLandmarks = smootherRef.current.smooth(pose.landmarks, now);
            body = computeBodyFeatures(
              smoothedLandmarks,
              now,
              brightness,
              lastBodyRef.current,
            );
            lastBodyRef.current = body;
            lastPoseAtRef.current = now;
            arm = armAnalyzerRef.current.add(
              smoothedLandmarks,
              computeHandPresence(hands),
              now,
              body?.bodyScale ?? 0,
            );
          } else {
            lastBodyRef.current = null;
            arm = armAnalyzerRef.current.add(null, 0, now, 0);
            if (now - lastPoseAtRef.current > 350) {
              smootherRef.current.reset();
            }
          }

          let motionRatio: number | null = null;
          if (openCvMotion && !openCvRequested) {
            openCvRequested = true;
            const analyzer = new OpenCvMotionAnalyzer();
            motionAnalyzerRef.current = analyzer;
            analyzer
              .init()
              .then(() => {
                if (!cancelled) setHasMotionAnalysis(true);
              })
              .catch((error) => {
                console.warn('[JumpVision] OpenCV.js indisponível.', error);
              });
          }
          const analyzer = motionAnalyzerRef.current;
          if (analyzer?.isReady()) {
            motionRatio = analyzer.analyze(video, now)?.lowerBodyMotion ?? null;
          }

          // Os frames vivem apenas nesta função: nada é gravado, salvo em
          // disco ou enviado. O vídeo é apenas a pré-visualização ao vivo.
          const frame: VisionFrame = {
            timestamp: now,
            pose: pose
              ? {
                  timestamp: now,
                  landmarks: smoothedLandmarks ?? pose.landmarks,
                  worldLandmarks: pose.worldLandmarks,
                }
              : null,
            hands,
            body,
            arm,
            brightness,
            motionRatio,
            videoWidth: video.videoWidth,
            videoHeight: video.videoHeight,
          };

          processedFrames += 1;
          onFrameRef.current?.(frame);

          const canvas = canvasRef.current;
          if (canvas) {
            if (showSkeletonRef.current) {
              drawSkeleton(
                canvas,
                video,
                smoothedLandmarks,
                hands,
                mirrorRef.current,
              );
              canvasHasContent = true;
            } else if (canvasHasContent) {
              clearSkeletonCanvas(canvas);
              canvasHasContent = false;
            }
          }

          fpsFrames += 1;
          if (now - fpsWindowStart >= 700) {
            const fps = (fpsFrames * 1000) / (now - fpsWindowStart);
            fpsWindowStart = now;
            fpsFrames = 0;
            if (now - lastStatePush > 600) {
              lastStatePush = now;
              setState((current) =>
                Math.abs(current.fps - fps) > 0.8
                  ? { ...current, fps: Math.round(fps * 10) / 10 }
                  : current,
              );
            }
          }
        };

        // requestVideoFrameCallback entrega exatamente quando um novo frame da
        // câmera está disponível: processa o frame mais recente e evita latência
        // de polling por requestAnimationFrame. Fallback para rAF se indisponível.
        const scheduleNext = () => {
          if (cancelled) return;
          const video = videoRef.current;
          if (
            useVideoCallbacks &&
            video &&
            typeof video.requestVideoFrameCallback === 'function'
          ) {
            videoFrameHandle = video.requestVideoFrameCallback(() => {
              if (!useVideoCallbacks || cancelled) return;
              processFrame();
              scheduleNext();
            });
          } else {
            rafId = requestAnimationFrame(() => {
              if (cancelled) return;
              processFrame();
              scheduleNext();
            });
          }
        };

        // Watchdog: alguns WebViews/navegadores podem suportar rVFC mas não
        // entregar callbacks (vídeo oculto/decodificador específico). Se isso
        // acontecer, troca automaticamente para requestAnimationFrame.
        watchdogId = window.setInterval(() => {
          if (cancelled) return;
          const video = videoRef.current;
          if (!video || video.paused || video.readyState < 2) {
            lastWatchdogFrames = processedFrames;
            return;
          }
          if (useVideoCallbacks && processedFrames === lastWatchdogFrames) {
            useVideoCallbacks = false;
            if (
              videoFrameHandle !== 0 &&
              typeof video.cancelVideoFrameCallback === 'function'
            ) {
              try {
                video.cancelVideoFrameCallback(videoFrameHandle);
              } catch {
                // Callback já executado.
              }
            }
            videoFrameHandle = 0;
            scheduleNext();
          }
          lastWatchdogFrames = processedFrames;
        }, 800);

        scheduleNext();
      } catch (error) {
        if (cancelled) return;
        console.error('[JumpVision] Falha ao carregar modelos de visão.', error);
        setState({
          status: 'error',
          error:
            'Não foi possível carregar os modelos locais de visão computacional. Verifique os arquivos em /models e recarregue o aplicativo.',
          delegate: null,
          poseReady: false,
          handsReady: false,
          fps: 0,
        });
      }
    };

    void boot();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (watchdogId) window.clearInterval(watchdogId);
      const video = videoRef.current;
      if (
        video &&
        videoFrameHandle !== 0 &&
        typeof video.cancelVideoFrameCallback === 'function'
      ) {
        try {
          video.cancelVideoFrameCallback(videoFrameHandle);
        } catch {
          // Callback já executado ou vídeo desmontado.
        }
      }
      poseEngineRef.current?.close();
      poseEngineRef.current = null;
      handEngineRef.current?.close();
      handEngineRef.current = null;
      motionAnalyzerRef.current?.dispose();
      motionAnalyzerRef.current = null;
      smootherRef.current.reset();
      armAnalyzerRef.current.reset();
      lastBodyRef.current = null;
    };
  }, [enabled, enableHands, openCvMotion, videoRef, canvasRef]);

  return { state, resetTracking, hasMotionAnalysis };
}

const canvasContexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

function getCanvasContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  let ctx = canvasContexts.get(canvas);
  if (!ctx) {
    ctx = canvas.getContext('2d') ?? undefined;
    if (!ctx) return null;
    canvasContexts.set(canvas, ctx);
  }
  return ctx;
}

function clearSkeletonCanvas(canvas: HTMLCanvasElement): void {
  const ctx = getCanvasContext(canvas);
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

function drawSkeleton(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  landmarks: NormalizedLandmark[] | null,
  hands: HandObservation[],
  mirror: boolean,
): void {
  const ctx = getCanvasContext(canvas);
  if (!ctx) return;

  const cssWidth = canvas.clientWidth;
  const cssHeight = canvas.clientHeight;
  if (cssWidth <= 0 || cssHeight <= 0) return;

  // 1,5x em vez de 2x reduz pixels preenchidos sem perda visível no overlay.
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const targetWidth = Math.round(cssWidth * dpr);
  const targetHeight = Math.round(cssHeight * dpr);
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!landmarks && hands.length === 0) return;
  if (video.videoWidth === 0 || video.videoHeight === 0) return;

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const scale = Math.max(cssWidth / vw, cssHeight / vh);
  const offsetX = (cssWidth - vw * scale) / 2;
  const offsetY = (cssHeight - vh * scale) / 2;

  const toCanvas = (landmark: { x: number; y: number }) => {
    const nx = mirror ? 1 - landmark.x : landmark.x;
    return {
      x: (offsetX + nx * vw * scale) * dpr,
      y: (offsetY + landmark.y * vh * scale) * dpr,
    };
  };

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (landmarks) {
    const points = landmarks.map(toCanvas);

    // Sem shadowBlur: o brilho borrado era o trecho mais caro do overlay e
    // atrasava o desenho em aparelhos sem GPU dedicada.
    ctx.strokeStyle = 'rgba(198, 255, 61, 0.78)';
    ctx.lineWidth = 2 * dpr;

    for (const [from, to] of POSE_CONNECTIONS) {
      const a = landmarks[from];
      const b = landmarks[to];
      if ((a.visibility ?? 1) < 0.3 || (b.visibility ?? 1) < 0.3) continue;
      ctx.beginPath();
      ctx.moveTo(points[from].x, points[from].y);
      ctx.lineTo(points[to].x, points[to].y);
      ctx.stroke();
    }

    for (let i = 0; i < points.length; i += 1) {
      const landmark = landmarks[i];
      if ((landmark.visibility ?? 1) < 0.35) continue;
      const emphasized = EMPHASIZED_JOINTS.has(i);
      ctx.beginPath();
      ctx.arc(
        points[i].x,
        points[i].y,
        (emphasized ? 3.4 : 1.9) * dpr,
        0,
        Math.PI * 2,
      );
      ctx.fillStyle = emphasized
        ? 'rgba(247, 255, 230, 0.96)'
        : 'rgba(198, 255, 61, 0.8)';
      ctx.fill();
    }
  }

  // Mãos detectadas pelo Hand Landmarker: pontos discretos em ciano.
  if (hands.length > 0) {
    ctx.strokeStyle = 'rgba(87, 216, 255, 0.58)';
    ctx.lineWidth = 1.6 * dpr;
    ctx.fillStyle = 'rgba(180, 240, 255, 0.92)';
    for (const hand of hands) {
      if (hand.landmarks.length < 21) continue;
      const points = hand.landmarks.map(toCanvas);
      for (const [from, to] of HAND_CONNECTIONS) {
        ctx.beginPath();
        ctx.moveTo(points[from].x, points[from].y);
        ctx.lineTo(points[to].x, points[to].y);
        ctx.stroke();
      }
      for (const point of points) {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 1.9 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

}
