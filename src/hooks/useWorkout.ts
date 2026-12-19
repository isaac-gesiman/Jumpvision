import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import type {
  ArmFeatures,
  BodyFeatures,
  CalibrationBaseline,
  ExerciseMode,
  SessionSnapshot,
  VisionFrame,
  WorkoutRecord,
} from '../types';
import { WorkoutSession } from '../engine/workout-session';
import { isNativePlatform } from '../utils/platform';
import { useVisionEngine } from './useVisionEngine';

interface UseWorkoutOptions {
  mode: ExerciseMode;
  weightKg: number;
  baseline: CalibrationBaseline | null;
  /** Qualidade da calibração guiada; null quando a linha de base será automática. */
  calibrationQuality: number | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  mirror: boolean;
  showSkeleton: boolean;
  targetFps: number;
  enableHands: boolean;
  openCvMotion?: boolean;
  onAppBackground?: () => void;
  onAppForeground?: () => void;
}

export function useWorkout({
  mode,
  weightKg,
  baseline,
  calibrationQuality,
  videoRef,
  canvasRef,
  mirror,
  showSkeleton,
  targetFps,
  enableHands,
  openCvMotion = false,
  onAppBackground,
  onAppForeground,
}: UseWorkoutOptions) {
  const sessionRef = useRef<WorkoutSession | null>(null);
  if (!sessionRef.current) {
    sessionRef.current = new WorkoutSession({
      mode,
      weightKg,
      baseline,
      calibrationQuality,
      now: performance.now(),
    });
  }
  const session = sessionRef.current;

  const [snapshot, setSnapshot] = useState<SessionSnapshot>(() =>
    session.getSnapshot(),
  );
  const backgroundRef = useRef(onAppBackground);
  const foregroundRef = useRef(onAppForeground);
  const lastFrameRef = useRef<{
    body: BodyFeatures | null;
    arm: ArmFeatures | null;
  }>({ body: null, arm: null });
  const finishingRef = useRef(false);

  useEffect(() => {
    backgroundRef.current = onAppBackground;
  }, [onAppBackground]);
  useEffect(() => {
    foregroundRef.current = onAppForeground;
  }, [onAppForeground]);

  const pushSnapshot = useCallback(() => {
    const now = performance.now();
    setSnapshot(session.tick(now));
  }, [session]);

  const onFrame = useCallback(
    (frame: VisionFrame) => {
      const now = frame.timestamp;
      lastFrameRef.current = { body: frame.body, arm: frame.arm };
      const result = session.processVision({
        body: frame.body,
        arm: frame.arm,
        now,
      });
      // Publica o contador no mesmo frame em que o salto é confirmado, sem
      // esperar o próximo ciclo de 100 ms do loop de interface.
      if (result.confirmedJump) {
        setSnapshot(session.getSnapshot());
      }
    },
    [session],
  );

  const vision = useVisionEngine({
    videoRef,
    canvasRef,
    enabled: true,
    mode,
    targetFps,
    showSkeleton,
    mirror,
    enableHands,
    openCvMotion,
    onFrame,
  });

  // Loop de interface: apenas lê o estado do motor; não é fonte de verdade
  // dos cronômetros. O tempo é derivado de performance.now() no motor.
  useEffect(() => {
    let rafId = 0;
    let lastPush = 0;
    const loop = () => {
      rafId = requestAnimationFrame(loop);
      const now = performance.now();
      if (now - lastPush < 100) return;
      lastPush = now;
      setSnapshot(session.tick(now));
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [session]);

  useEffect(() => {
    const handleVisibility = (hidden: boolean) => {
      if (finishingRef.current) return;
      if (hidden) {
        session.setAllowActive(false);
        session.markTrackingLost(performance.now());
        backgroundRef.current?.();
      } else {
        session.setAllowActive(true);
        foregroundRef.current?.();
      }
      setSnapshot(session.tick(performance.now()));
    };

    const onVisibilityChange = () => handleVisibility(document.hidden);

    let removeNativeListener: (() => void) | null = null;
    if (isNativePlatform()) {
      const listenerPromise = CapacitorApp.addListener(
        'appStateChange',
        ({ isActive }) => handleVisibility(!isActive),
      );
      listenerPromise
        .then((listener) => {
          removeNativeListener = () => {
            void listener.remove();
          };
        })
        .catch(() => {
          // Fallback para visibilitychange.
        });
    }

    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      removeNativeListener?.();
    };
  }, [session]);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!finishingRef.current && session.getState() !== 'FINISHED') {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [session]);

  const pause = useCallback(() => {
    session.manualPause(performance.now());
    setSnapshot(session.getSnapshot());
  }, [session]);

  const resume = useCallback(() => {
    session.manualResume(performance.now());
    vision.resetTracking();
    setSnapshot(session.getSnapshot());
  }, [session, vision]);

  const finish = useCallback((): WorkoutRecord => {
    finishingRef.current = true;
    const record = session.finish(performance.now());
    setSnapshot(session.getSnapshot());
    return record;
  }, [session]);

  const markTrackingLost = useCallback(() => {
    session.markTrackingLost(performance.now());
    pushSnapshot();
  }, [session, pushSnapshot]);

  const markError = useCallback(() => {
    session.markError(performance.now());
    pushSnapshot();
  }, [session, pushSnapshot]);

  const recoverFromError = useCallback(() => {
    session.recoverFromError(performance.now());
    vision.resetTracking();
    pushSnapshot();
  }, [session, vision, pushSnapshot]);

  const recalibrate = useCallback(() => {
    session.recalibrate(performance.now());
    vision.resetTracking();
    pushSnapshot();
  }, [session, vision, pushSnapshot]);

  return useMemo(
    () => ({
      snapshot,
      vision,
      pause,
      resume,
      finish,
      markTrackingLost,
      markError,
      recoverFromError,
      recalibrate,
      session,
    }),
    [
      snapshot,
      vision,
      pause,
      resume,
      finish,
      markTrackingLost,
      markError,
      recoverFromError,
      recalibrate,
      session,
    ],
  );
}
