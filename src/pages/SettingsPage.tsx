import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BrainCircuit,
  Camera,
  Check,
  Cpu,
  Database,
  Download,
  ExternalLink,
  FileText,
  Info,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { clsx } from 'clsx';
import {
  Dialog,
  HealthNotice,
  PageHeader,
  PublicPrivacyLink,
  Segmented,
  Toggle,
} from '../components/ui';
import {
  APP_ID,
  APP_NAME,
  APP_VERSION,
  PRIVACY_CONTACT,
} from '../constants/app';
import { useHistory, useProfile, useSettings } from '../state/AppProviders';
import type { CameraFacing, CameraQuality } from '../types';
import { downloadJson } from '../utils/download';
import {
  getTemporalModelInfo,
  type TemporalModelInfo,
} from '../vision/classification/temporal-model';
import { formatDateTime } from '../utils/time';

type FpsOption = '12' | '18' | '24' | '30';

const QUALITY_OPTIONS: Array<{ value: CameraQuality; label: string }> = [
  { value: 'auto', label: 'Automática' },
  { value: 'balanced', label: 'Equilibrada' },
  { value: 'performance', label: 'Desempenho' },
];

const FACING_OPTIONS: Array<{ value: CameraFacing; label: string }> = [
  { value: 'user', label: 'Frontal' },
  { value: 'environment', label: 'Traseira' },
];

const FPS_OPTIONS: Array<{ value: FpsOption; label: string }> = [
  { value: '12', label: '12 fps' },
  { value: '18', label: '18 fps' },
  { value: '24', label: '24 fps' },
  { value: '30', label: '30 fps' },
];

export function SettingsPage() {
  const { settings, updateSettings, resetAllSettings } = useSettings();
  const { profile } = useProfile();
  const { records, clearHistory } = useHistory();
  const [resetSettingsOpen, setResetSettingsOpen] = useState(false);
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const modelInfo = useMemo<TemporalModelInfo>(() => getTemporalModelInfo(), []);

  const announce = (message: string) => {
    setFeedback(message);
    window.setTimeout(() => {
      setFeedback((current) => (current === message ? null : current));
    }, 2400);
  };

  const handleExport = () => {
    downloadJson('jumpvision-dados-locais.json', {
      app: APP_NAME,
      appVersion: APP_VERSION,
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile,
      settings,
      records,
    });
    announce('Arquivo JSON gerado com seus dados locais.');
  };

  const handleClearHistory = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await clearHistory();
      setClearHistoryOpen(false);
      announce('Histórico de treinos apagado.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetSettings = () => {
    resetAllSettings();
    setResetSettingsOpen(false);
    announce('Ajustes restaurados para o padrão.');
  };

  const handleRevokeConsent = () => {
    updateSettings({ cameraConsentAt: null });
    announce(
      'Consentimento registrado no app foi limpo. A permissão do sistema continua válida até ser revogada nas configurações do aparelho.',
    );
  };

  return (
    <div>
      <PageHeader
        eyebrow="AJUSTES"
        title="Preferências"
        subtitle="Controle como a câmera e a visão computacional trabalham no seu dispositivo. As alterações são salvas automaticamente e valem para os próximos treinos."
      />

      {feedback && (
        <div
          role="status"
          className="mb-5 flex items-start gap-2.5 rounded-2xl border border-lime/20 bg-lime/[0.07] px-4 py-3 text-xs leading-relaxed text-lime"
        >
          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">{feedback}</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Câmera e treino */}
        <section className="panel p-5 sm:p-6 lg:col-span-2">
          <SectionHeading
            icon={<SlidersHorizontal className="h-4 w-4" />}
            eyebrow="CÂMERA E TREINO"
            title="Como o treino é capturado"
          />

          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <div>
              <p className="mb-2 text-sm font-medium text-white">Câmera padrão</p>
              <Segmented
                ariaLabel="Câmera padrão"
                options={FACING_OPTIONS}
                value={settings.cameraFacing}
                onChange={(cameraFacing) => updateSettings({ cameraFacing })}
                className="w-full sm:w-auto"
              />
              <p className="mt-2 text-xs leading-relaxed text-mist">
                Você pode alternar a câmera durante a calibração e o treino sem
                perder saltos ou tempo já registrados.
              </p>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-white">
                Qualidade da imagem
              </p>
              <Segmented
                ariaLabel="Qualidade da câmera"
                options={QUALITY_OPTIONS}
                value={settings.cameraQuality}
                onChange={(cameraQuality) =>
                  updateSettings({ cameraQuality })
                }
                className="w-full sm:w-auto"
              />
              <p className="mt-2 text-xs leading-relaxed text-mist">
                Desempenho usa 640×480 (mais leve e com menor latência);
                Equilibrada usa 960×540. Todas rodam a até 30 fps.
              </p>
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-white">
                Análise de pose por segundo
              </p>
              <Segmented
                ariaLabel="Taxa de análise"
                options={FPS_OPTIONS}
                value={String(settings.analysisFps) as FpsOption}
                onChange={(value) =>
                  updateSettings({
                    analysisFps: Number(value) as 12 | 18 | 24 | 30,
                  })
                }
                className="w-full sm:w-auto"
              />
              <p className="mt-2 text-xs leading-relaxed text-mist">
                Mais fps melhora a leitura de saltos rápidos; menos fps reduz o
                consumo de bateria em aparelhos mais simples.
              </p>
            </div>

            <div className="rounded-2xl border border-white/[0.06] bg-ink-900/55 px-4 py-1">
              <Toggle
                checked={settings.skeletonVisible}
                onChange={(skeletonVisible) =>
                  updateSettings({ skeletonVisible })
                }
                label="Mostrar esqueleto na câmera"
                description="Exibe os pontos do corpo durante o treino. Também pode ser alternado ao vivo. Nenhum frame é gravado."
              />
              <div className="border-t border-white/[0.055]" />
              <Toggle
                checked={settings.mirrorFrontCamera}
                onChange={(mirrorFrontCamera) =>
                  updateSettings({ mirrorFrontCamera })
                }
                label="Espelhar câmera frontal"
                description="A pré-visualização e o esqueleto ficam como em um espelho."
              />
              <div className="border-t border-white/[0.055]" />
              <Toggle
                checked={settings.handTracking}
                onChange={(handTracking) =>
                  updateSettings({ handTracking })
                }
                label="Detectar mãos (experimental)"
                description="Carrega o Hand Landmarker extra no Polichinelo. Desligado por padrão: o rastreio pelas mãos do Pose já basta e o app fica mais leve."
              />
              <div className="border-t border-white/[0.055]" />
              <Toggle
                checked={settings.haptics}
                onChange={(haptics) => updateSettings({ haptics })}
                label="Vibração ao confirmar salto"
                description="Um toque curto no celular quando um salto é validado. No navegador depende do suporte à vibração."
              />
            </div>
          </div>

          <div className="mt-5 grid gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/[0.06] bg-ink-900/55 px-4 py-1">
              <Toggle
                checked={settings.showTechnicalDetails}
                onChange={(showTechnicalDetails) =>
                  updateSettings({ showTechnicalDetails })
                }
                label="Mostrar detalhes técnicos"
                description="FPS, delegado de execução (GPU/CPU), brilho e estado interno durante calibração e treino."
              />
            </div>
            <div className="rounded-2xl border border-white/[0.06] bg-ink-900/55 px-4 py-1">
              <Toggle
                checked={settings.reducedMotion}
                onChange={(reducedMotion) => updateSettings({ reducedMotion })}
                label="Reduzir animações"
                description="Preferência salva. O sistema também respeita a configuração de acessibilidade do aparelho."
              />
            </div>
          </div>
        </section>

        {/* Inteligência no dispositivo */}
        <section className="panel p-5 sm:p-6">
          <SectionHeading
            icon={<BrainCircuit className="h-4 w-4" />}
            eyebrow="VISÃO COMPUTACIONAL"
            title="O que roda no dispositivo"
          />

          <div className="mt-5 space-y-2.5">
            <TechnologyRow
              icon={<Cpu className="h-4 w-4" />}
              name="MediaPipe Pose Landmarker"
              status="Incluído"
              statusTone="on"
              description="33 pontos corporais por frame; base da contagem biomecânica. Modelo lite embutido no app, com WASM local."
            />
            <TechnologyRow
              icon={<Cpu className="h-4 w-4" />}
              name="MediaPipe Hand Landmarker"
              status="Incluído"
              statusTone="on"
              description="Pontos das mãos como apoio para a presença e o gesto dos braços, especialmente no Polichinelo. Se falhar, o treino continua com o rastreamento corporal."
            />
            <TechnologyRow
              icon={<BrainCircuit className="h-4 w-4" />}
              name="Classificador temporal (TensorFlow.js)"
              status={
                modelInfo.status === 'available'
                  ? 'Modelo local disponível'
                  : 'Não treinado'
              }
              statusTone={modelInfo.status === 'available' ? 'info' : 'neutral'}
              description={
                modelInfo.status === 'available' && modelInfo.metadata
                  ? `Modelo treinado em ${formatDateTime(modelInfo.metadata.trainedAt)} com ${modelInfo.metadata.samples} amostras (validação ${(modelInfo.metadata.validationAccuracy * 100).toFixed(1)}%). Nenhum peso é baixado da internet.`
                  : 'Nenhum peso treinado é embutido. A contagem usa o motor biomecânico determinístico; o TF.js permanece apenas como arquitetura opcional para quando existir um modelo validado com dados reais.'
              }
            />
            <TechnologyRow
              icon={<Database className="h-4 w-4" />}
              name="OpenCV.js — análise de movimento"
              status={settings.openCvMotion ? 'Sob demanda' : 'Desativado'}
              statusTone={settings.openCvMotion ? 'info' : 'neutral'}
              description="Diferença entre frames para estimar energia de movimento. É complementar, não identifica a corda e nunca conta repetições sozinho."
              action={
                <div className="mt-2.5">
                  <Toggle
                    checked={settings.openCvMotion}
                    onChange={(openCvMotion) =>
                      updateSettings({ openCvMotion })
                    }
                    label="Ativar análise complementar com OpenCV.js"
                    description="Carrega o OpenCV.js local (~10 MB) durante o treino. Pode reduzir o FPS em aparelhos mais modestos."
                  />
                </div>
              }
            />
            <TechnologyRow
              icon={<Cpu className="h-4 w-4" />}
              name="Detector visual de corda (YOLO/ONNX)"
              status="Não incluído"
              statusTone="neutral"
              description="A evidência visual da corda é opcional. Sem um modelo validado embutido, o detector permanece indisponível e a contagem não depende dele."
            />
          </div>
        </section>

        {/* Dados e privacidade */}
        <section className="panel p-5 sm:p-6">
          <SectionHeading
            icon={<ShieldCheck className="h-4 w-4" />}
            eyebrow="DADOS E PRIVACIDADE"
            title="Seus dados, sob seu controle"
          />

          <div className="mt-5 space-y-3">
            <div className="rounded-2xl border border-white/[0.06] bg-ink-900/55 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Camera className="h-4 w-4 text-mist" />
                Consentimento de câmera
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-mist">
                {settings.cameraConsentAt
                  ? `Registrado neste dispositivo em ${formatDateTime(settings.cameraConsentAt)}. A permissão do sistema é solicitada na primeira vez que a câmera é ligada.`
                  : 'Ainda não há consentimento registrado. Ele será registrado quando você iniciar a calibração de um treino.'}
              </p>
              {settings.cameraConsentAt && (
                <button
                  type="button"
                  onClick={handleRevokeConsent}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-mist underline decoration-white/20 underline-offset-4 transition hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Limpar consentimento registrado no app
                </button>
              )}
            </div>

            <div className="rounded-2xl border border-white/[0.06] bg-ink-900/55 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Database className="h-4 w-4 text-mist" />
                Armazenamento local
              </div>
              <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-mist">
                <li>
                  <span className="text-white/80">IndexedDB:</span>{' '}
                  {records.length} treino{records.length === 1 ? '' : 's'}{' '}
                  registrado{records.length === 1 ? '' : 's'} neste dispositivo.
                </li>
                <li>
                  <span className="text-white/80">localStorage:</span> perfil e
                  ajustes.
                </li>
                <li>
                  <span className="text-white/80">Câmera:</span> processada em
                  memória; nenhuma imagem ou vídeo é gravado.
                </li>
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExport}
                  className="btn-secondary min-h-10 px-4 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exportar dados (JSON)
                </button>
                <button
                  type="button"
                  onClick={() => setClearHistoryOpen(true)}
                  disabled={records.length === 0}
                  className="btn-secondary min-h-10 px-4 text-xs hover:border-red-400/30 hover:text-red-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Apagar histórico
                </button>
              </div>
            </div>

            <Link
              to="/privacy"
              className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-ink-900/55 p-4 transition hover:border-white/[0.12] hover:bg-white/[0.04]"
            >
              <span className="flex items-center gap-3">
                <FileText className="h-4 w-4 text-lime" />
                <span>
                  <span className="block text-sm font-medium text-white">
                    Política de Privacidade
                  </span>
                  <span className="mt-0.5 block text-xs text-mist">
                    Versão no app e página pública em HTTPS
                  </span>
                </span>
              </span>
              <span className="text-mist">→</span>
            </Link>
          </div>
        </section>

        {/* Sobre */}
        <section className="panel p-5 sm:p-6 lg:col-span-2">
          <SectionHeading
            icon={<Smartphone className="h-4 w-4" />}
            eyebrow="SOBRE"
            title="JumpVision"
          />
          <div className="mt-5 grid gap-4 md:grid-cols-[1fr_1fr]">
            <dl className="grid grid-cols-2 gap-3">
              <AboutItem label="Versão" value={APP_VERSION} />
              <AboutItem label="Aplicativo" value={APP_ID} />
              <AboutItem label="Modelos" value="Pose + Mãos (locais)" />
              <AboutItem label="Contagem" value="Motor biomecânico" />
            </dl>
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-mist">
                O JumpVision foi feito para treinar sem login, sem anúncios e sem
                enviar sua imagem para lugar nenhum. Pula Corda e Polichinelo são
                contados por ciclos completos de salto (preparação, impulsão,
                elevação, aterrissagem e confirmação).
              </p>
              <div className="flex flex-wrap gap-2">
                <PublicPrivacyLink className="btn-secondary min-h-10 px-4 text-xs">
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir política pública
                </PublicPrivacyLink>
                <a
                  href={`mailto:${PRIVACY_CONTACT}`}
                  className="btn-secondary min-h-10 px-4 text-xs"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Contato de privacidade
                </a>
                <button
                  type="button"
                  onClick={() => setResetSettingsOpen(true)}
                  className="btn-ghost min-h-10 px-4 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar ajustes padrão
                </button>
              </div>
            </div>
          </div>
          <div className="mt-5">
            <HealthNotice compact />
          </div>
        </section>
      </div>

      <p className="mt-6 text-center text-[11px] leading-relaxed text-mist/60 sm:hidden">
        <Info className="mr-1 inline h-3 w-3" />
        As alterações são aplicadas aos próximos treinos.
      </p>

      <Dialog
        open={resetSettingsOpen}
        onClose={() => setResetSettingsOpen(false)}
        title="Restaurar ajustes padrão?"
        description="Preferências de câmera, esqueleto, vibração e detalhes técnicos voltam ao padrão. Perfil e histórico não são alterados."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetSettingsOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleResetSettings}
              className="btn-primary"
            >
              <RotateCcw className="h-4 w-4" />
              Restaurar padrão
            </button>
          </>
        }
      />

      <Dialog
        open={clearHistoryOpen}
        onClose={() => {
          if (!busy) setClearHistoryOpen(false);
        }}
        title="Apagar todo o histórico?"
        description={`Os ${records.length} treinos registrados neste dispositivo serão removidos permanentemente. Perfil e ajustes serão mantidos.`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setClearHistoryOpen(false)}
              disabled={busy}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleClearHistory()}
              disabled={busy}
              className="btn-danger"
            >
              <Trash2 className="h-4 w-4" />
              {busy ? 'Apagando…' : 'Apagar histórico'}
            </button>
          </>
        }
      />
    </div>
  );
}

function SectionHeading({
  icon,
  eyebrow,
  title,
}: {
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.035] text-lime">
        {icon}
      </span>
      <div>
        <p className="eyebrow mb-1">{eyebrow}</p>
        <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
          {title}
        </h2>
      </div>
    </div>
  );
}

function TechnologyRow({
  icon,
  name,
  status,
  statusTone,
  description,
  action,
}: {
  icon: React.ReactNode;
  name: string;
  status: string;
  statusTone: 'on' | 'info' | 'neutral';
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-ink-900/55 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 text-mist">{icon}</span>
          <div className="min-w-0">
            <p className="text-sm font-medium leading-snug text-white">{name}</p>
            <p className="mt-1 text-xs leading-relaxed text-mist">
              {description}
            </p>
          </div>
        </div>
        <span
          className={clsx(
            'shrink-0 rounded-full border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.12em]',
            statusTone === 'on' && 'border-lime/25 bg-lime/10 text-lime',
            statusTone === 'info' && 'border-electric/25 bg-electric/10 text-electric',
            statusTone === 'neutral' && 'border-white/10 bg-white/[0.04] text-mist',
          )}
        >
          {status}
        </span>
      </div>
      {action}
    </div>
  );
}

function AboutItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-ink-900/55 p-3.5">
      <dt className="stat-label mb-1.5">{label}</dt>
      <dd className="break-words font-mono text-sm font-semibold tracking-[-0.02em] text-white">
        {value}
      </dd>
    </div>
  );
}
