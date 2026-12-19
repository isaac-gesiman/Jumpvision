import {
  useCallback,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type {
  CalibrationState,
  ExerciseMode,
  FramingStatus,
  VisionFrame,
} from '../types';
import {
  CalibrationController,
  emptyCalibrationState,
} from '../vision/calibration';
import { useVisionEngine } from './useVisionEngine';

interface UseCalibrationOptions {
  enabled: boolean;
  mode: ExerciseMode;
  videoRef: RefObject<HTMLVideoElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  mirror: boolean;
  showSkeleton: boolean;
}

export function useCalibration({
  enabled,
  mode,
  videoRef,
  canvasRef,
  mirror,
  showSkeleton,
}: UseCalibrationOptions) {
  const controllerRef = useRef(new CalibrationController());
  const [calibration, setCalibration] = useState<CalibrationState>(
    emptyCalibrationState(),
  );
  const lastPushRef = useRef(0);
  const previousReadyRef = useRef(false);

  const onFrame = useCallback((frame: VisionFrame) => {
    const next = controllerRef.current.add(frame.body, frame.timestamp);
    const now = frame.timestamp;
    const readyChanged = next.ready !== previousReadyRef.current;
    if (now - lastPushRef.current > 90 || readyChanged) {
      lastPushRef.current = now;
      previousReadyRef.current = next.ready;
      setCalibration((previous) => {
        if (
          previous.ready === next.ready &&
          previous.progress === next.progress &&
          previous.issues.join('|') === next.issues.join('|') &&
          previous.framing === next.framing &&
          previous.brightness === next.brightness &&
          previous.stable === next.stable
        ) {
          return previous;
        }
        return next;
      });
    }
  }, []);

  const vision = useVisionEngine({
    videoRef,
    canvasRef,
    enabled,
    mode,
    targetFps: 30,
    showSkeleton,
    mirror,
    enableHands: false,
    openCvMotion: false,
    onFrame,
  });

  const reset = useCallback(() => {
    controllerRef.current.reset();
    setCalibration(emptyCalibrationState());
    lastPushRef.current = 0;
    vision.resetTracking();
  }, [vision]);

  return {
    calibration,
    vision,
    reset,
  };
}

export type CalibrationFraming = FramingStatus;
