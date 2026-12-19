import { motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Circle,
  Footprints,
  Info,
  LoaderCircle,
  PersonStanding,
  Play,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Sun,
  SwitchCamera,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { clsx } from 'clsx';
import { Brand } from '../components/Brand';
import { ExerciseGlyph } from '../components/ExerciseArt';
import { HealthNotice, Spinner } from '../components/ui';
import { EXERCISES } from '../constants/app';
import { useCalibration } from '../hooks/useCalibration';
import { useCamera } from '../hooks/useCamera';
import { useProfile, useSettings } from '../state/AppProviders';
import type { ExerciseMode } from '../types';
import { clamp } from '../utils/math';

export function SetupPage() {
  const { mode: modeParam } = useParams<{ mode: string }>();
  const navigate = useNavigate();
  const mode: ExerciseMode | null =
    modeParam === 'jump-rope' || modeParam === 'shadow-rope' ? modeParam : null;

  const { profile, updateProfile } = useProfile();
  const { settings, updateSettings } = useSettings();
  const [stage, setStage] = useState<'intro' | 'calibrating'>('intro');
  const [pendingStart, setPendingStart] = useState(false);
  const [autoStartArmed, setAutoStartArmed] = useState(false);
  const [weightInput, setWeightInput] = useState(
    profile.weightKg ? String(profile.weightKg).replace('.', ',') : '',
  );
  const [weightError, setWeightError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const camera = useCamera(videoRef, {
    onInterrupted: () => {
      if (stage === 'calibrating') {
        calibration.reset();
      }
    },
  });

  const mirror = settings.mirrorFrontCamera && camera.facing === 'user';
  const calibration = useCalibration({
    enabled: stage === 'calibrating' && mode !== null,
    mode: mode ?? 'jump-rope',
    videoRef,
    canvasRef,
    mirror,
    showSkeleton: true,
  });
  const calibrationRef = useRef(calibration.calibration);
  calibrationRef.current = calibration.calibration;
  const stopCamera = camera.stop;

  useEffect(() => {
    if (!mode) navigate('/', { replace: true });
  }, [mode, navigate]);

  useEffect(() => {
    if (stage !== 'calibrating' || !pendingStart) return;
    setPendingStart(false);
    void camera.start(settings.cameraFacing, settings.cameraQuality);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, pendingStart]);

  const parsedWeight = Number(weightInput.replace(',', '.'));
  const weightValid = Number.isFinite(parsedWeight) && parsedWeight >= 20 && parsedWeight <= 400;

  const beginCalibration = () => {
    if (!mode) return;
    if (!weightValid) {
      setWeightError('Informe um peso entre 20 e 400 kg.');
      return;
    }
    setWeightError(null);
    updateProfile({ weightKg: parsedWeight });
    if (!settings.cameraConsentAt) {
      updateSettings({ cameraConsentAt: new Date().toISOString() });
    }
    setStage('calibrating');
    setPendingStart(true);
  };

  const leaveCalibration = () => {
    camera.stop();
    calibration.reset();
    setAutoStartArmed(false);
    setStage('intro');
  };

  const handleSwitchCamera = async () => {
    calibration.reset();
    await camera.switchCamera(settings.cameraQuality);
    calibration.reset();
  };

  const handleRetry = async () => {
    calibration.reset();
    const ok = await camera.retry(settings.cameraQuality);
    if (ok) calibration.reset();
  };

  const startWorkout = () => {
    if (!mode) return;
    const current = calibrationRef.current;
    if (!current.ready || !current.baseline) return;
    camera.stop();
    navigate(`/workout/${mode}`, {
      replace: true,
      state: { baseline: current.baseline, quality: current.quality },
    });
  };

  // Começa sem linha de base: o próprio treino captura a linha de base
  // automaticamente assim que a pessoa fica em pé e estável, sem precisar
  // voltar até o celular.
  const startWithoutCalibration = () => {
    if (!mode) return;
    if (!weightValid) {
      setWeightError('Informe um peso entre 20 e 400 kg.');
      return;
    }
    setWeightError(null);
    updateProfile({ weightKg: parsedWeight });
    if (!settings.cameraConsentAt) {
      updateSettings({ cameraConsentAt: new Date().toISOString() });
    }
    camera.stop();
    calibration.reset();
    setAutoStartArmed(false);
    navigate(`/workout/${mode}`, {
      replace: true,
      state: { baseline: null, quality: null },
    });
  };

  const calibrationReady = calibration.calibration.ready;

  // Ao concluir a calibração, arma o início automático. Se a câmera for
  // trocada ou a linha de base for invalidada, o início é desarmado.
  useEffect(() => {
    if (stage !== 'calibrating' || !calibrationReady) {
      setAutoStartArmed(false);
      return;
    }
    setAutoStartArmed(true);
  }, [stage, calibrationReady]);

  // Inicia o treino sozinho após uma breve pausa para a pessoa ver o "Tudo
  // pronto" — ela já está longe do celular e não precisa tocar em nada.
  useEffect(() => {
    if (!autoStartArmed || !mode) return;
    const timer = window.setTimeout(() => {
      const current = calibrationRef.current;
      if (!current.ready || !current.baseline) return;
      stopCamera();
      navigate(`/workout/${mode}`, {
        replace: true,
        state: { baseline: current.baseline, quality: current.quality },
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [autoStartArmed, mode, navigate, stopCamera]);

  if (!mode) return null;
  const meta = EXERCISES[mode];

  if (stage === 'intro') {
    return (
      <div className="relative min-h-dvh overflow-hidden bg-ink-950">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute inset-0 bg-grid-faint bg-[size:56px_56px] opacity-35 [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
          <div
            className={clsx(
              'absolute -top-52 left-1/2 h-[520px] w-[760px] -translate-x-1/2 rounded-full blur-[130px]',
              mode === 'jump-rope' ? 'bg-lime/[0.07]' : 'bg-electric/[0.06]',
            )}
          />
        </div>

        <div className="relative mx-auto max-w-4xl px-4 pb-16 pt-safe sm:px-6">
          <header className="mb-8 flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="inline-flex items-center gap-2 rounded-full py-2 pr-3 text-sm font-medium text-mist transition hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </button>
            <Link to="/" aria-label="JumpVision, início">
              <Brand />
            </Link>
          </header>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
          >
            <div className="mb-7 flex items-start gap-4">
              <span
                className={clsx(
                  'flex h-16 w-16 shrink-0 items-center justify-center rounded-[22px] border',
                  mode === 'jump-rope'
                    ? 'border-lime/25 bg-lime/[0.08] text-lime'
                    : 'border-electric/25 bg-electric/[0.08] text-electric',
                )}
              >
                <ExerciseGlyph mode={mode} className="h-11 w-11" />
              </span>
              <div>
                <p className="eyebrow mb-2">{meta.eyebrow}</p>
                <h1 className="font-display text-4xl font-semibold leading-[1.02] tracking-[-0.045em] text-white sm:text-5xl">
                  {meta.name}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mist sm:text-base">
                  {meta.description}
                </p>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_1.05fr]">
              <section className="panel p-5 sm:p-6">
                <p className="eyebrow mb-4">ANTES DE COMEÇAR</p>
                <ol className="space-y-4">
                  {meta.instructions.map((instruction, index) => (
                    <li key={instruction} className="flex gap-3.5">
                      <span
                        className={clsx(
                          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold',
                          mode === 'jump-rope'
                            ? 'bg-lime/12 text-lime'
                            : 'bg-electric/12 text-electric',
                        )}
                      >
                        {index + 1}
                      </span>
                      <span className="text-sm leading-relaxed text-white/80">
                        {instruction}
                      </span>
                    </li>
                  ))}
                </ol>

                <div className="mt-6 rounded-2xl border border-white/[0.06] bg-ink-900/60 p-4">
                  <div className="flex gap-3">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-mist" />
                    <p className="text-xs leading-relaxed text-mist">
                      A câmera precisa enxergar da cabeça aos pés. Uma distância de
                      2 a 3 metros, com o celular apoiado na horizontal, costuma
                      funcionar bem. Não é necessário cadastro.
                    </p>
                  </div>
                </div>

                <div className="mt-5">
                  <HealthNotice compact />
                </div>
              </section>

              <section className="panel overflow-hidden p-5 sm:p-6">
                <div className="mb-5 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-lime/20 bg-lime/[0.08] text-lime">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-white">
                      Câmera com consentimento
                    </h2>
                    <p className="text-xs text-mist">Você decide quando ligar.</p>
                  </div>
                </div>

                <ul className="space-y-3 text-sm leading-relaxed text-white/78">
                  <ConsentItem>
                    Os frames são processados <strong className="font-semibold text-white">localmente</strong> para estimar os pontos do corpo e das mãos.
                  </ConsentItem>
                  <ConsentItem>
                    Nenhuma imagem ou vídeo é gravado ou enviado para servidores.
                  </ConsentItem>
                  <ConsentItem>
                    A câmera é liberada ao sair da calibração ou encerrar o treino.
                  </ConsentItem>
                  <ConsentItem>
                    A permissão do sistema será solicitada agora. Você pode recusar e continuar usando histórico e perfil.
                  </ConsentItem>
                </ul>

                <div className="mt-6">
                  <label htmlFor="setup-weight" className="label">
                    Seu peso corporal (kg)
                  </label>
                  <div className="relative">
                    <input
                      id="setup-weight"
                      inputMode="decimal"
                      autoComplete="off"
                      value={weightInput}
                      onChange={(event) => {
                        setWeightInput(event.target.value.replace(/[^0-9.,]/g, ''));
                        setWeightError(null);
                      }}
                      placeholder="Ex.: 70"
                      className={clsx('input pr-12', weightError && 'border-red-400/60')}
                      aria-invalid={Boolean(weightError)}
                      aria-describedby="setup-weight-help"
                    />
                    <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs text-mist">
                      kg
                    </span>
                  </div>
                  <p id="setup-weight-help" className="mt-2 text-[11px] leading-relaxed text-mist/80">
                    O peso é armazenado apenas neste dispositivo e usado exclusivamente
                    na estimativa de calorias pelo tempo ativo. Faixas de referência:
                    Pula Corda {meta.metLabel.toLowerCase()}.
                  </p>
                  {(weightError || !weightValid) && (
                    <p className={clsx('mt-2 text-xs', weightError ? 'text-red-300' : 'text-mist/60')}>
                      {weightError ?? 'Informe seu peso para liberar o treino.'}
                    </p>
                  )}
                </div>

                {camera.status === 'error' && camera.error && (
                  <div className="mt-4 rounded-2xl border border-red-400/20 bg-red-500/10 p-3.5 text-xs leading-relaxed text-red-100">
                    <div className="flex gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{camera.error.message}</span>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={beginCalibration}
                  disabled={!weightValid || camera.status === 'starting'}
                  className="btn-primary mt-5 w-full"
                >
                  {camera.status === 'starting' ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                  Permitir câmera e calibrar
                  <ChevronRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={startWithoutCalibration}
                  disabled={!weightValid || camera.status === 'starting'}
                  className="btn-secondary mt-2.5 w-full"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Pular calibração e começar agora
                </button>
                <p className="mt-2 text-center text-[11px] leading-relaxed text-mist/75">
                  Ao calibrar, o treino começa automaticamente — você não precisa
                  voltar até o celular. No início rápido, o app captura a linha de
                  base sozinho assim que você ficar parado por um instante.
                </p>
                <p className="mt-3 text-center text-[11px] leading-relaxed text-mist/70">
                  Ao continuar, você autoriza o acesso à câmera somente durante o
                  uso do treino. Veja a{' '}
                  <Link to="/privacy" className="underline decoration-white/20 underline-offset-2 hover:text-white">
                    Política de Privacidade
                  </Link>
                  .
                </p>
              </section>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  const camReady = camera.status === 'active';
  const visionReady = calibration.vision.state.status === 'ready';
  const visionLoading =
    calibration.vision.state.status === 'loading' || camera.status === 'starting';
  const visionError = calibration.vision.state.error;
  const showError = camera.status === 'error' && camera.error;
  const cal = calibration.calibration;
  const canStart = camReady && visionReady && cal.ready && Boolean(cal.baseline);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink-950 landscape:flex-row">
      {/* PALCO DA CÂMERA */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
        <video
          ref={videoRef}
          className={clsx('absolute inset-0 h-full w-full object-cover', mirror && 'mirror-x')}
          playsInline
          muted
          autoPlay
        />
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/80 via-black/30 to-transparent" />

        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-safe">
          <button
            type="button"
            onClick={leaveCalibration}
            className="icon-button"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <span className="glass-dark inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium text-white">
            <span
              className={clsx(
                'h-1.5 w-1.5 rounded-full',
                mode === 'jump-rope' ? 'bg-lime' : 'bg-electric',
              )}
            />
            {meta.name}
          </span>
          <button
            type="button"
            onClick={() => void handleSwitchCamera()}
            disabled={camera.status === 'starting'}
            className="icon-button"
            aria-label="Alternar câmera"
          >
            <SwitchCamera className="h-5 w-5" />
          </button>
        </div>

        {/* Guias de enquadramento */}
        {camReady && !showError && (
          <div className="pointer-events-none absolute inset-x-8 bottom-8 top-24 sm:inset-x-16 sm:top-28" aria-hidden="true">
            <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-2 border-t-2 border-white/30" />
            <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-2 border-t-2 border-white/30" />
            <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-2 border-l-2 border-white/30" />
            <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-2 border-r-2 border-white/30" />
          </div>
        )}

        {visionLoading && !showError && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/45 p-6 backdrop-blur-[2px]">
            <div className="glass-dark max-w-xs rounded-3xl p-6 text-center">
              <LoaderCircle className="mx-auto mb-4 h-8 w-8 animate-spin text-lime" />
              <p className="font-display text-lg font-semibold text-white">
                {camera.status === 'starting' ? 'Iniciando câmera' : 'Carregando visão computacional'}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-mist">
                {camera.status === 'starting'
                  ? 'Se o navegador pedir permissão, escolha Permitir.'
                  : 'O modelo de pose é carregado do próprio aplicativo e processado no dispositivo.'}
              </p>
            </div>
          </div>
        )}

        {visionError && !showError && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/65 p-6">
            <div className="glass-dark max-w-sm rounded-3xl p-6 text-center">
              <AlertCircle className="mx-auto mb-3 h-7 w-7 text-red-300" />
              <p className="font-display text-lg font-semibold text-white">
                Visão computacional indisponível
              </p>
              <p className="mt-2 text-xs leading-relaxed text-mist">{visionError}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="btn-secondary mt-5 w-full"
              >
                <RefreshCw className="h-4 w-4" />
                Recarregar
              </button>
            </div>
          </div>
        )}

        {showError && camera.error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 p-6">
            <div className="glass-dark max-w-sm rounded-3xl p-6 text-center">
              <CameraOffIcon />
              <p className="mt-3 font-display text-lg font-semibold text-white">
                Não foi possível acessar a câmera
              </p>
              <p className="mt-2 text-xs leading-relaxed text-mist">
                {camera.error.message}
              </p>
              <div className="mt-5 flex flex-col gap-2">
                {camera.error.recoverable && (
                  <button
                    type="button"
                    onClick={() => void handleRetry()}
                    className="btn-primary w-full"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Tentar novamente
                  </button>
                )}
                <button
                  type="button"
                  onClick={leaveCalibration}
                  className="btn-secondary w-full"
                >
                  Voltar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* PAINEL DE CALIBRAÇÃO */}
      <aside className="glass-dark flex shrink-0 flex-col border-t border-white/[0.08] px-5 pb-safe pt-4 landscape:w-[340px] landscape:border-l landscape:border-t-0 landscape:pb-5 landscape:pt-safe lg:w-[380px]">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <p className="eyebrow mb-1">CALIBRAÇÃO</p>
              <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
                {cal.ready ? 'Tudo pronto.' : 'Enquadre o corpo inteiro'}
              </h2>
            </div>
            <span
              className={clsx(
                'font-mono text-sm font-semibold',
                cal.ready ? 'text-lime' : 'text-mist',
              )}
            >
              {Math.round(cal.progress * 100)}%
            </span>
          </div>

          <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
            <motion.div
              className={clsx(
                'h-full rounded-full',
                cal.ready ? 'bg-lime' : 'bg-lime/70',
              )}
              animate={{ width: `${Math.round(cal.progress * 100)}%` }}
              transition={{ duration: 0.2 }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <CalibrationCheck
              ok={cal.fullBodyVisible}
              label="Corpo inteiro"
              icon={<PersonStanding className="h-3.5 w-3.5" />}
            />
            <CalibrationCheck
              ok={cal.feetVisible}
              label="Pés visíveis"
              icon={<Footprints className="h-3.5 w-3.5" />}
            />
            <CalibrationCheck
              ok={cal.brightness >= 0.16}
              label="Boa iluminação"
              icon={<Sun className="h-3.5 w-3.5" />}
            />
            <CalibrationCheck
              ok={cal.ready || cal.stable}
              label="Parado e estável"
              icon={<ScanLine className="h-3.5 w-3.5" />}
            />
          </div>

          <div className="mt-3 min-h-[38px]">
            {cal.issues.length > 0 ? (
              <p className="flex items-start gap-2 rounded-xl border border-amber-300/15 bg-amber-300/[0.06] px-3 py-2 text-xs leading-relaxed text-amber-100/85">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {cal.issues[0]}
              </p>
            ) : cal.ready ? (
              <p className="flex items-center gap-2 text-xs text-lime/90">
                <Check className="h-4 w-4" />
                Linha de base capturada. Iniciando o treino automaticamente…
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-mist/75">
                Fique de pé, com os braços relaxados, até a barra completar.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={startWorkout}
            disabled={!canStart}
            className="btn-primary mt-3 w-full"
          >
            <Play className="h-4 w-4 fill-current" />
            Iniciar treino
          </button>
          {!cal.ready && (
            <button
              type="button"
              onClick={startWithoutCalibration}
              className="mt-1.5 w-full rounded-xl py-2 text-xs font-medium text-mist transition hover:text-white"
            >
              Pular calibração e começar agora
            </button>
          )}

          {settings.showTechnicalDetails && (
            <p className="mt-2 text-center font-mono text-[10px] text-mist/60">
              {calibration.vision.state.delegate ?? '—'} ·{' '}
              {calibration.vision.state.fps.toFixed(1)} fps · brilho{' '}
              {Math.round(cal.brightness * 100)}%
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}

function ConsentItem({ children }: { children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-lime/12 text-lime">
        <Check className="h-3 w-3" strokeWidth={2.5} />
      </span>
      <span>{children}</span>
    </li>
  );
}

function CalibrationCheck({
  ok,
  label,
  icon,
}: {
  ok: boolean;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <div
      className={clsx(
        'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition',
        ok
          ? 'border-lime/20 bg-lime/[0.07] text-lime'
          : 'border-white/[0.06] bg-white/[0.025] text-mist',
      )}
    >
      <span className="shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
      <span className="ml-auto shrink-0">
        {ok ? <Check className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5 opacity-40" />}
      </span>
    </div>
  );
}

function CameraOffIcon() {
  return (
    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-red-400/20 bg-red-500/10 text-red-200">
      <Camera className="h-5 w-5" />
    </span>
  );
}
