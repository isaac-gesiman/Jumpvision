import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  EyeOff,
  Flame,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  ScanLine,
  SwitchCamera,
  Timer,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { App as CapacitorApp } from '@capacitor/app';
import { clsx } from 'clsx';
import { ExerciseGlyph } from '../components/ExerciseArt';
import { Dialog, HealthNotice } from '../components/ui';
import { EXERCISES } from '../constants/app';
import { useCamera, type UseCameraResult } from '../hooks/useCamera';
import { useWakeLock } from '../hooks/useWakeLock';
import { useWorkout } from '../hooks/useWorkout';
import { useHistory, useProfile, useSettings } from '../state/AppProviders';
import type {
  CalibrationBaseline,
  ExerciseMode,
  SessionSnapshot,
} from '../types';
import { tapFeedback } from '../utils/haptics';
import {
  RECOGNITION_LABELS,
  TONE_CLASSES,
  TONE_DOT,
  toneForRecognition,
  type StatusTone,
} from '../utils/labels';
import { isNativePlatform } from '../utils/platform';
import { formatClock, formatDateTime } from '../utils/time';

interface WorkoutLocationState {
  baseline?: CalibrationBaseline | null;
  quality?: number | null;
}

export function WorkoutPage() {
  const { mode: modeParam } = useParams<{ mode: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const mode: ExerciseMode | null =
    modeParam === 'jump-rope' || modeParam === 'shadow-rope' ? modeParam : null;
  const { profile } = useProfile();
  const navState = (location.state ?? null) as WorkoutLocationState | null;
  const baseline = navState?.baseline ?? null;
  const quality = navState?.quality ?? null;
  const hasWeight =
    profile.weightKg !== null &&
    Number.isFinite(profile.weightKg) &&
    profile.weightKg >= 20 &&
    profile.weightKg <= 400;

  // Sem peso não há estimativa de calorias: volta ao Setup para preencher.
  // Sem linha de base também é permitido: o treino captura a calibração
  // automática assim que a pessoa fica estável em pé.
  const valid = mode !== null && hasWeight;

  useEffect(() => {
    if (!valid && mode) {
      navigate(`/setup/${mode}`, { replace: true });
    } else if (!valid) {
      navigate('/', { replace: true });
    }
  }, [valid, mode, navigate]);

  if (!valid || !mode) return null;

  return (
    <WorkoutRunner
      mode={mode}
      baseline={baseline}
      calibrationQuality={quality}
    />
  );
}

function WorkoutRunner({
  mode,
  baseline,
  calibrationQuality,
}: {
  mode: ExerciseMode;
  baseline: CalibrationBaseline | null;
  calibrationQuality: number | null;
}) {
  const navigate = useNavigate();
  const { settings, updateSettings } = useSettings();
  const { addRecord } = useHistory();
  const meta = EXERCISES[mode];

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraRef = useRef<UseCameraResult | null>(null);
  const qualityRef = useRef(settings.cameraQuality);
  qualityRef.current = settings.cameraQuality;

  const [finishOpen, setFinishOpen] = useState(false);
  const finishOpenRef = useRef(false);
  finishOpenRef.current = finishOpen;
  const [ending, setEnding] = useState(false);
  const lastJumpsRef = useRef(0);

  const { profile } = useProfile();

  const workout = useWorkout({
    mode,
    weightKg: profile.weightKg ?? 70,
    baseline,
    calibrationQuality,
    videoRef,
    canvasRef,
    mirror: settings.mirrorFrontCamera,
    showSkeleton: settings.skeletonVisible,
    targetFps: settings.analysisFps,
    // Hand Landmarker é opcional e só faz sentido no Polichinelo; desligado
    // por padrão para reduzir CPU/GPU e latência.
    enableHands: settings.handTracking && mode === 'shadow-rope',
    openCvMotion: settings.openCvMotion,
    onAppForeground: () => {
      const camera = cameraRef.current;
      if (camera && camera.status === 'error' && camera.error?.recoverable) {
        void camera.retry(qualityRef.current);
      }
    },
  });

  const { snapshot } = workout;

  const camera = useCamera(videoRef, {
    onInterrupted: () => {
      workout.markError();
    },
  });
  cameraRef.current = camera;

  const { start: startCamera, stop: stopCamera, status: cameraStatus } = camera;

  useWakeLock(true);

  // Inicia a câmera uma única vez ao montar o treino e libera ao sair.
  useEffect(() => {
    void startCamera(settings.cameraFacing, qualityRef.current);
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Espelha erros e recuperações da câmera na máquina de estados do treino.
  useEffect(() => {
    if (camera.status === 'error') {
      workout.markError();
    } else if (camera.status === 'active' && workout.session.getState() === 'ERROR') {
      workout.recoverFromError();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera.status]);

  // Feedback tátil apenas quando um salto é confirmado pelo motor.
  useEffect(() => {
    if (snapshot.jumps > lastJumpsRef.current && settings.haptics) {
      void tapFeedback('light');
    }
    lastJumpsRef.current = snapshot.jumps;
  }, [snapshot.jumps, settings.haptics]);

  // Botão voltar do Android: nunca descarta um treino em andamento sem confirmação.
  useEffect(() => {
    if (!isNativePlatform()) return;
    let remove: (() => void) | null = null;
    CapacitorApp.addListener('backButton', () => {
      if (finishOpenRef.current) {
        setFinishOpen(false);
      } else if (workout.session.getState() === 'MANUAL_PAUSE') {
        setFinishOpen(true);
      } else {
        workout.pause();
        setFinishOpen(true);
      }
    })
      .then((listener) => {
        remove = () => {
          void listener.remove();
        };
      })
      .catch(() => undefined);
    return () => remove?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSwitchCamera = useCallback(async () => {
    if (cameraRef.current?.status === 'starting' || ending) return;
    // Preserva contadores, cronômetros e calorias; apenas reinicia a linha de base.
    workout.recalibrate();
    workout.vision.resetTracking();
    await cameraRef.current?.switchCamera(qualityRef.current);
  }, [ending, workout]);

  const handleRetryCamera = useCallback(async () => {
    workout.vision.resetTracking();
    const ok = await cameraRef.current?.retry(qualityRef.current);
    if (ok) {
      workout.vision.resetTracking();
    }
  }, [workout]);

  const handleConfirmFinish = useCallback(async () => {
    if (ending) return;
    setEnding(true);
    try {
      const record = workout.finish();
      stopCamera();
      try {
        await addRecord(record);
      } catch (error) {
        console.warn('[JumpVision] Não foi possível salvar no histórico.', error);
      }
      navigate(`/result/${record.id}`, { replace: true, state: { record } });
    } catch (error) {
      console.error('[JumpVision] Falha ao encerrar treino.', error);
      setEnding(false);
    }
  }, [addRecord, ending, navigate, stopCamera, workout]);

  const handleDiscard = useCallback(() => {
    stopCamera();
    navigate('/', { replace: true });
  }, [navigate, stopCamera]);

  const togglePause = useCallback(() => {
    if (snapshot.state === 'MANUAL_PAUSE') {
      workout.resume();
    } else {
      workout.pause();
    }
  }, [snapshot.state, workout]);

  const toggleSkeleton = useCallback(() => {
    updateSettings({ skeletonVisible: !settings.skeletonVisible });
  }, [settings.skeletonVisible, updateSettings]);

  const mirror = settings.mirrorFrontCamera && camera.facing === 'user';
  const paused = snapshot.state === 'MANUAL_PAUSE';
  const cameraError = camera.status === 'error' ? camera.error : null;
  const visionError = workout.vision.state.error;
  const visionLoading = workout.vision.state.status === 'loading';
  const cameraStarting = camera.status === 'idle' || camera.status === 'starting';
  const showBootOverlay =
    !paused && !cameraError && (cameraStarting || visionLoading);
  const hint = buildHint(snapshot);

  return (
    <div className="fixed inset-0 z-50 select-none overflow-hidden bg-black text-white">
      <video
        ref={videoRef}
        className={clsx(
          'absolute inset-0 h-full w-full object-cover',
          mirror && 'mirror-x',
        )}
        playsInline
        muted
        autoPlay
      />
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      />

      {/* Gradientes para legibilidade sobre a câmera */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-10 h-32 bg-gradient-to-b from-black/75 via-black/25 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-72 bg-gradient-to-t from-black/60 to-transparent landscape:hidden"
        aria-hidden="true"
      />

      {/* Barra superior */}
      <div className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-4 pt-safe landscape:right-[336px] lg:right-[366px]">
        <button
          type="button"
          onClick={() => setFinishOpen(true)}
          className="icon-button"
          aria-label="Encerrar treino"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <span className="glass-dark inline-flex min-w-0 items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium text-white">
          <ExerciseGlyph
            mode={mode}
            className={clsx(
              'h-4 w-4 shrink-0',
              mode === 'jump-rope' ? 'text-lime' : 'text-electric',
            )}
          />
          <span className="whitespace-nowrap">{meta.name}</span>
          <span
            className={clsx(
              'ml-0.5 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em]',
              TONE_CLASSES[hint.tone],
            )}
          >
            <span
              className={clsx(
                'h-1.5 w-1.5 rounded-full',
                TONE_DOT[hint.tone],
                snapshot.state === 'ACTIVE' && 'animate-pulse',
              )}
            />
            {hint.label}
          </span>
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSwitchCamera()}
            disabled={camera.status === 'starting' || ending}
            className="icon-button"
            aria-label="Alternar câmera"
            title="Alternar câmera"
          >
            <SwitchCamera className="h-[19px] w-[19px]" />
          </button>
          <button
            type="button"
            onClick={toggleSkeleton}
            className={clsx(
              'icon-button',
              settings.skeletonVisible && 'border-lime/35 text-lime',
            )}
            aria-label={
              settings.skeletonVisible
                ? 'Ocultar esqueleto'
                : 'Mostrar esqueleto'
            }
            aria-pressed={settings.skeletonVisible}
            title={settings.skeletonVisible ? 'Ocultar esqueleto' : 'Mostrar esqueleto'}
          >
            {settings.skeletonVisible ? (
              <ScanLine className="h-[19px] w-[19px]" />
            ) : (
              <EyeOff className="h-[19px] w-[19px]" />
            )}
          </button>
        </div>
      </div>

      {/* Dica de reconhecimento */}
      {!cameraError && !showBootOverlay && !paused && (
        <div className="pointer-events-none absolute inset-x-0 top-[72px] z-20 flex justify-center px-4 landscape:right-[336px] lg:right-[366px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${hint.label}-${hint.text}`}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className={clsx(
                'glass-dark inline-flex max-w-[92%] items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium shadow-lg',
                hint.tone === 'red' && 'text-red-100',
                hint.tone === 'amber' && 'text-amber-50',
                hint.tone === 'lime' && 'text-lime',
                hint.tone === 'cyan' && 'text-electric',
                hint.tone === 'neutral' && 'text-white/85',
              )}
            >
              <span
                className={clsx(
                  'h-1.5 w-1.5 shrink-0 rounded-full',
                  TONE_DOT[hint.tone],
                )}
              />
              <span className="line-clamp-2 text-center leading-snug">
                {hint.text}
              </span>
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {/* Estado: pausado ou rastreamento perdido */}
      {!cameraError && !showBootOverlay && (paused || snapshot.state === 'TRACKING_LOST') && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-6 pb-64 landscape:pb-0 landscape:pr-[336px] lg:pr-[366px]">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="glass-dark max-w-sm rounded-3xl px-6 py-5 text-center shadow-panel"
          >
            <span
              className={clsx(
                'mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border',
                paused
                  ? 'border-amber-300/25 bg-amber-300/10 text-amber-100'
                  : 'border-red-400/25 bg-red-500/10 text-red-200',
              )}
            >
              {paused ? (
                <Pause className="h-5 w-5" />
              ) : (
                <AlertCircle className="h-5 w-5" />
              )}
            </span>
            <p className="font-display text-xl font-semibold tracking-[-0.02em] text-white">
              {paused ? 'Treino pausado' : 'Rastreamento perdido'}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-mist">
              {paused
                ? 'O tempo total continua contando. O tempo ativo e as calorias ficam parados até você retomar.'
                : snapshot.message ??
                  'Enquadre o corpo inteiro para voltar a contar seus saltos.'}
            </p>
            {!paused && (
              <p className="mt-2 text-[11px] text-mist/70">
                Seus saltos já confirmados estão salvos.
              </p>
            )}
          </motion.div>
        </div>
      )}

      {/* Overlay de carregamento */}
      {showBootOverlay && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-6 backdrop-blur-[2px]">
          <div className="glass-dark max-w-xs rounded-3xl p-6 text-center">
            <LoaderCircle className="mx-auto mb-4 h-8 w-8 animate-spin text-lime" />
            <p className="font-display text-lg font-semibold text-white">
              {cameraStarting ? 'Preparando a câmera' : 'Carregando visão computacional'}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-mist">
              {cameraStarting
                ? 'Se o sistema pedir permissão, escolha Permitir. Seus dados já registrados continuam no treino.'
                : 'Carregando o modelo local de pose. Nada é gravado: os frames são analisados na memória e descartados na hora.'}
            </p>
          </div>
        </div>
      )}

      {/* Overlay de erro de câmera */}
      {cameraError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-6 backdrop-blur-sm">
          <div className="glass-dark w-full max-w-sm rounded-3xl p-6 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-400/25 bg-red-500/10 text-red-200">
              <Camera className="h-5 w-5" />
            </span>
            <p className="font-display text-xl font-semibold text-white">
              Não foi possível acessar a câmera
            </p>
            <p className="mt-2 text-xs leading-relaxed text-mist">
              {cameraError.message}
            </p>
            <p className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2 text-[11px] leading-relaxed text-mist/80">
              O treino continua aberto: seu tempo total, saltos confirmados e
              calorias já registrados foram preservados.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {cameraError.recoverable && (
                <button
                  type="button"
                  onClick={() => void handleRetryCamera()}
                  className="btn-primary w-full"
                >
                  <RefreshCw className="h-4 w-4" />
                  Tentar novamente
                </button>
              )}
              <button
                type="button"
                onClick={() => setFinishOpen(true)}
                className="btn-secondary w-full"
              >
                Encerrar treino
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Erro dos modelos de visão */}
      {visionError && !cameraError && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-6 backdrop-blur-sm">
          <div className="glass-dark w-full max-w-sm rounded-3xl p-6 text-center">
            <AlertCircle className="mx-auto mb-3 h-7 w-7 text-red-300" />
            <p className="font-display text-xl font-semibold text-white">
              Visão computacional indisponível
            </p>
            <p className="mt-2 text-xs leading-relaxed text-mist">{visionError}</p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="btn-primary w-full"
              >
                <RefreshCw className="h-4 w-4" />
                Recarregar aplicativo
              </button>
              <button
                type="button"
                onClick={() => setFinishOpen(true)}
                className="btn-secondary w-full"
              >
                Encerrar treino
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contador flutuante */}
      {!cameraError && !showBootOverlay && (
        <div className="pointer-events-none absolute left-5 top-[118px] z-20 landscape:bottom-auto landscape:left-auto landscape:right-[368px] landscape:top-[132px] lg:right-[398px]">
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.22em] text-white/60">
            Saltos confirmados
          </p>
          <div className="mt-1 flex items-end gap-3">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={snapshot.jumps}
                initial={{ opacity: 0.4, y: 10, scale: 1.08 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, position: 'absolute' }}
                transition={{ duration: 0.11, ease: [0.2, 0.8, 0.2, 1] }}
                className="inline-block font-mono text-[76px] font-semibold leading-[0.86] tracking-[-0.08em] text-white drop-shadow-[0_6px_24px_rgba(0,0,0,0.55)] sm:text-[92px]"
              >
                {snapshot.jumps}
              </motion.span>
            </AnimatePresence>
            {snapshot.currentStreak >= 3 && (
              <span className="mb-2 inline-flex items-center gap-1 rounded-full border border-lime/30 bg-lime/15 px-2.5 py-1 font-mono text-[10px] font-semibold text-lime backdrop-blur">
                <Flame className="h-3 w-3" />
                {snapshot.currentStreak} seguidas
              </span>
            )}
          </div>
        </div>
      )}

      {/* Painel inferior / lateral */}
      <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end landscape:flex-row landscape:items-stretch landscape:justify-end">
        <section
          className="pointer-events-auto relative w-full rounded-t-[30px] border-t border-white/10 bg-ink-950/85 px-4 pb-safe pt-4 shadow-[0_-20px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl landscape:h-full landscape:w-[336px] landscape:rounded-none landscape:rounded-l-[30px] landscape:border-l landscape:border-t-0 landscape:px-5 landscape:pb-5 landscape:pt-safe lg:w-[366px]"
          aria-label="Painel do treino"
        >
          <div className="mx-auto flex h-full w-full max-w-md flex-col justify-end landscape:justify-between">
            {/* Indicadores */}
            <div className="grid grid-cols-4 gap-2">
              <StatCell
                label="Ativo"
                value={formatClock(snapshot.activeMs)}
                icon={<Timer className="h-3 w-3" />}
                accent="lime"
                active={snapshot.state === 'ACTIVE'}
              />
              <StatCell
                label="Total"
                value={formatClock(snapshot.totalMs)}
                icon={<Timer className="h-3 w-3" />}
              />
              <StatCell
                label="Kcal"
                value={String(Math.round(snapshot.calories))}
                icon={<Flame className="h-3 w-3" />}
              />
              <StatCell
                label="Cadência"
                value={
                  snapshot.cadence > 0 ? String(Math.round(snapshot.cadence)) : '—'
                }
                icon={<TrendingUp className="h-3 w-3" />}
              />
            </div>

            {/* Mensagem de estado */}
            <div className="mt-3 flex items-center gap-2.5 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-3.5 py-2.5">
              <span
                className={clsx(
                  'h-2 w-2 shrink-0 rounded-full',
                  TONE_DOT[hint.tone],
                  (snapshot.state === 'ACTIVE' || snapshot.isAirborne) &&
                    'animate-pulse',
                )}
              />
              <p className="min-w-0 flex-1 text-xs leading-snug text-white/80">
                {hint.panelMessage}
              </p>
              {snapshot.trackingQuality === 'good' && (
                <Check className="h-3.5 w-3.5 shrink-0 text-lime/80" aria-hidden="true" />
              )}
            </div>

            {/* Controles */}
            <div className="mt-3 flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                disabled={ending || snapshot.state === 'ERROR'}
                className={clsx(
                  'min-h-[54px] flex-1',
                  paused ? 'btn-primary' : 'btn-secondary',
                )}
              >
                {paused ? (
                  <Play className="h-4 w-4 fill-current" />
                ) : (
                  <Pause className="h-4 w-4" />
                )}
                {paused ? 'Retomar' : 'Pausar'}
              </button>
              <button
                type="button"
                onClick={() => setFinishOpen(true)}
                disabled={ending}
                className="btn-primary min-h-[54px] flex-1"
              >
                <Check className="h-4 w-4" strokeWidth={2.5} />
                Encerrar
              </button>
            </div>

            {settings.showTechnicalDetails && (
              <p className="mt-2 text-center font-mono text-[9px] uppercase tracking-wider text-mist/55">
                {workout.vision.state.delegate ?? '—'} ·{' '}
                {workout.vision.state.fps.toFixed(1)} fps ·{' '}
                {snapshot.recognitionState} ·{' '}
                {snapshot.weightKg ? `${snapshot.weightKg} kg` : 'sem peso'} ·{' '}
                {snapshot.met.toFixed(2)} MET
              </p>
            )}
          </div>
        </section>
      </div>

      <Dialog
        open={finishOpen}
        onClose={() => {
          if (!ending) setFinishOpen(false);
        }}
        title="Encerrar treino?"
        description="Você pode retomar depois de onde parou se quiser continuar. Ao encerrar, o resultado é salvo apenas neste dispositivo."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={handleDiscard}
              disabled={ending}
              className="btn-ghost sm:mr-auto"
            >
              Descartar
            </button>
            <button
              type="button"
              onClick={() => setFinishOpen(false)}
              disabled={ending}
              className="btn-secondary"
            >
              Continuar treinando
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmFinish()}
              disabled={ending}
              className="btn-primary"
            >
              {ending ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Encerrar e salvar
            </button>
          </>
        }
      >
        <div className="rounded-2xl border border-white/[0.06] bg-ink-900/70 p-4">
          <div className="flex items-center gap-3">
            <span
              className={clsx(
                'flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border',
                mode === 'jump-rope'
                  ? 'border-lime/20 bg-lime/[0.08] text-lime'
                  : 'border-electric/20 bg-electric/[0.08] text-electric',
              )}
            >
              <ExerciseGlyph mode={mode} className="h-7 w-7" />
            </span>
            <div>
              <p className="font-display text-base font-semibold text-white">
                {meta.name}
              </p>
              <p className="text-[11px] text-mist">
                Iniciado em {formatDateTime(sessionStartIso(snapshot.totalMs))}
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <div>
              <p className="stat-label mb-1">Pulos</p>
              <p className="font-mono text-xl font-semibold tracking-[-0.04em] text-white">
                {snapshot.jumps}
              </p>
            </div>
            <div>
              <p className="stat-label mb-1">Ativo</p>
              <p className="font-mono text-xl font-semibold tracking-[-0.04em] text-white">
                {formatClock(snapshot.activeMs)}
              </p>
            </div>
            <div>
              <p className="stat-label mb-1">Kcal</p>
              <p className="font-mono text-xl font-semibold tracking-[-0.04em] text-white">
                {Math.round(snapshot.calories)}
              </p>
            </div>
          </div>
          {snapshot.jumps === 0 && (
            <p className="mt-3 text-[11px] leading-relaxed text-mist/80">
              Nenhum salto foi confirmado neste treino. Se descartar, nada será
              salvo no histórico.
            </p>
          )}
        </div>
        <div className="mt-4">
          <HealthNotice compact />
        </div>
      </Dialog>
    </div>
  );
}

function sessionStartIso(elapsedMs: number): string {
  return new Date(Date.now() - elapsedMs).toISOString();
}

function StatCell({
  label,
  value,
  icon,
  accent,
  active,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent?: 'lime';
  active?: boolean;
}) {
  return (
    <div
      className={clsx(
        'rounded-2xl border px-2.5 py-2.5 transition-colors',
        accent === 'lime' && active
          ? 'border-lime/25 bg-lime/[0.08]'
          : 'border-white/[0.06] bg-white/[0.03]',
      )}
    >
      <p
        className={clsx(
          'mb-1 flex items-center gap-1 font-mono text-[9px] font-medium uppercase tracking-[0.14em]',
          accent === 'lime' && active ? 'text-lime/90' : 'text-mist',
        )}
      >
        {icon}
        <span className="truncate">{label}</span>
      </p>
      <p className="font-mono text-[17px] font-semibold leading-none tracking-[-0.04em] text-white tabular sm:text-[19px]">
        {value}
      </p>
    </div>
  );
}

interface Hint {
  label: string;
  tone: StatusTone;
  text: string;
  panelMessage: string;
}

function buildHint(snapshot: SessionSnapshot): Hint {
  const state = snapshot.state;

  if (state === 'MANUAL_PAUSE') {
    return {
      label: 'Pausado',
      tone: 'amber',
      text: 'Treino pausado',
      panelMessage: 'Retome quando estiver pronto. O tempo total continua.',
    };
  }
  if (state === 'ERROR') {
    return {
      label: 'Erro',
      tone: 'red',
      text: 'Câmera indisponível',
      panelMessage: 'Reconecte a câmera para continuar contando.',
    };
  }
  if (state === 'TRACKING_LOST') {
    return {
      label: 'Sem rastreio',
      tone: 'red',
      text: snapshot.message ?? 'Enquadre o corpo inteiro',
      panelMessage:
        'Enquadre o corpo inteiro. O tempo total continua; o ativo fica pausado.',
    };
  }

  const recTone = toneForRecognition(snapshot.recognitionState);
  const label =
    state === 'RESTING' && snapshot.recognitionState !== 'OUT_OF_FRAME'
      ? 'Descanso'
      : snapshot.recognitionState === 'JUMPING'
        ? 'Ativo'
        : RECOGNITION_LABELS[snapshot.recognitionState];

  let text: string;
  if (snapshot.message) {
    text = snapshot.message;
  } else if (state === 'READY' && snapshot.jumps === 0) {
    text =
      snapshot.mode === 'shadow-rope'
        ? 'Fique em pé e comece a girar ou abrir os braços e as pernas saltando'
        : 'Fique em pé e comece a pular';
  } else if (snapshot.isAirborne) {
    text = 'No ar…';
  } else if (state === 'RESTING') {
    text = 'Descanso — volte a pular quando quiser';
  } else if (state === 'ACTIVE') {
    text =
      snapshot.mode === 'shadow-rope'
        ? 'Mantenha os braços e as pernas abrindo no ritmo dos saltos'
        : 'Ritmo constante. Cada salto é confirmado na aterrissagem.';
  } else {
    text = 'Tudo pronto para o próximo salto';
  }

  let panelMessage: string;
  if (snapshot.message) {
    panelMessage = snapshot.message;
  } else if (state === 'ACTIVE') {
    panelMessage =
      snapshot.currentStreak >= 2
        ? `Sequência de ${snapshot.currentStreak} saltos confirmados`
        : 'Salto confirmado. Continue neste ritmo.';
  } else if (state === 'RESTING') {
    panelMessage = 'Descanso em andamento. O tempo ativo está pausado.';
  } else if (snapshot.jumps === 0) {
    panelMessage = snapshot.baselineReady
      ? 'Tudo pronto. Comece a pular quando quiser.'
      : 'Fique em pé por um instante para estabilizar a leitura.';
  } else {
    panelMessage = 'Aguardando o próximo salto.';
  }

  const tone: StatusTone =
    state === 'RESTING' || snapshot.isAirborne ? 'cyan' : recTone;

  return {
    label,
    tone,
    text,
    panelMessage,
  };
}
