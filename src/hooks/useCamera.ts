import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react';
import type { CameraFacing, CameraQuality } from '../types';
import {
  CameraController,
  type CameraTrackInfo,
} from '../services/camera-controller';
import { CameraError, type CameraErrorCode } from '../services/camera-errors';

export type CameraStatus = 'idle' | 'starting' | 'active' | 'error' | 'stopped';

export interface CameraState {
  status: CameraStatus;
  error: { code: CameraErrorCode; message: string; recoverable: boolean } | null;
  trackInfo: CameraTrackInfo | null;
  facing: CameraFacing;
}

interface UseCameraOptions {
  onInterrupted?: () => void;
}

export interface UseCameraResult extends CameraState {
  start: (facing: CameraFacing, quality: CameraQuality) => Promise<boolean>;
  switchCamera: (quality: CameraQuality) => Promise<boolean>;
  stop: () => void;
  retry: (quality: CameraQuality) => Promise<boolean>;
  clearError: () => void;
}

export function useCamera(
  videoRef: RefObject<HTMLVideoElement | null>,
  options: UseCameraOptions = {},
): UseCameraResult {
  const controllerRef = useRef<CameraController | null>(null);
  const lastRequestRef = useRef<{ facing: CameraFacing; quality: CameraQuality }>({
    facing: 'user',
    quality: 'auto',
  });
  const interruptedRef = useRef(options.onInterrupted);
  const activeRef = useRef(false);

  const [state, setState] = useState<CameraState>({
    status: 'idle',
    error: null,
    trackInfo: null,
    facing: 'user',
  });

  useEffect(() => {
    interruptedRef.current = options.onInterrupted;
  }, [options.onInterrupted]);

  const ensureController = useCallback((): CameraController | null => {
    const video = videoRef.current;
    if (!video) return null;
    if (!controllerRef.current) {
      const controller = new CameraController(video);
      controller.onInterrupted(() => {
        if (!activeRef.current) return;
        activeRef.current = false;
        setState((current) => ({
          ...current,
          status: 'error',
          error: {
            code: 'interrupted',
            message:
              'A câmera foi interrompida pelo sistema ou por outro aplicativo. Toque em tentar novamente.',
            recoverable: true,
          },
        }));
        interruptedRef.current?.();
      });
      controllerRef.current = controller;
    }
    return controllerRef.current;
  }, [videoRef]);

  const start = useCallback(
    async (facing: CameraFacing, quality: CameraQuality): Promise<boolean> => {
      const controller = ensureController();
      if (!controller) {
        setState((current) => ({
          ...current,
          status: 'error',
          error: {
            code: 'not-found',
            message: 'Pré-visualização da câmera não está pronta.',
            recoverable: true,
          },
        }));
        return false;
      }

      lastRequestRef.current = { facing, quality };
      setState((current) => ({
        ...current,
        status: 'starting',
        error: null,
      }));

      try {
        const info = await controller.start(facing, quality);
        activeRef.current = true;
        setState({
          status: 'active',
          error: null,
          trackInfo: info,
          facing: info.facing,
        });
        return true;
      } catch (error) {
        const mapped =
          error instanceof CameraError
            ? error
            : new CameraError('unknown', 'Não foi possível iniciar a câmera.');
        activeRef.current = false;
        if (mapped.code !== 'aborted') {
          setState((current) => ({
            ...current,
            status: 'error',
            error: {
              code: mapped.code,
              message: mapped.userMessage,
              recoverable: mapped.recoverable,
            },
          }));
        }
        return false;
      }
    },
    [ensureController],
  );

  const stop = useCallback(() => {
    activeRef.current = false;
    controllerRef.current?.stop();
    setState((current) => ({
      ...current,
      status: 'stopped',
      error: null,
      trackInfo: null,
    }));
  }, []);

  const switchCamera = useCallback(
    async (quality: CameraQuality): Promise<boolean> => {
      const controller = ensureController();
      if (!controller) return false;
      const currentFacing = lastRequestRef.current.facing;
      const nextFacing: CameraFacing =
        currentFacing === 'user' ? 'environment' : 'user';
      lastRequestRef.current = { facing: nextFacing, quality };
      setState((current) => ({
        ...current,
        status: 'starting',
        error: null,
      }));
      try {
        const info = await controller.switch(nextFacing, quality);
        activeRef.current = true;
        setState({
          status: 'active',
          error: null,
          trackInfo: info,
          facing: info.facing,
        });
        return true;
      } catch (error) {
        const mapped =
          error instanceof CameraError
            ? error
            : new CameraError('unknown', 'Não foi possível alternar a câmera.');
        activeRef.current = false;
        if (mapped.code !== 'aborted') {
          setState((current) => ({
            ...current,
            status: 'error',
            error: {
              code: mapped.code,
              message: mapped.userMessage,
              recoverable: mapped.recoverable,
            },
            trackInfo: null,
          }));
        }
        return false;
      }
    },
    [ensureController],
  );

  const retry = useCallback(
    async (quality: CameraQuality): Promise<boolean> => {
      const request = lastRequestRef.current;
      return start(request.facing, quality);
    },
    [start],
  );

  const clearError = useCallback(() => {
    setState((current) => ({
      ...current,
      error: null,
      status: current.status === 'error' ? 'idle' : current.status,
    }));
  }, []);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      controllerRef.current?.stop();
      controllerRef.current = null;
    };
  }, []);

  return {
    ...state,
    start,
    switchCamera,
    stop,
    retry,
    clearError,
  };
}
