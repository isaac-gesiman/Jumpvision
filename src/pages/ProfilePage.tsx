import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Flame,
  Info,
  Save,
  ShieldCheck,
  Timer,
  Trash2,
  UserRound,
  Weight,
  Zap,
} from 'lucide-react';
import { clsx } from 'clsx';
import {
  Dialog,
  InlineSuccess,
  PageHeader,
} from '../components/ui';
import { aggregate } from '../engine/statistics';
import { useHistory, useProfile } from '../state/AppProviders';
import { downloadJson } from '../utils/download';
import { formatDurationShort } from '../utils/time';

function parseOptionalNumber(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (normalized === '') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function ProfilePage() {
  const { profile, updateProfile } = useProfile();
  const { records, clearHistory } = useHistory();
  const [name, setName] = useState(profile.name);
  const [weight, setWeight] = useState(
    profile.weightKg !== null ? String(profile.weightKg).replace('.', ',') : '',
  );
  const [age, setAge] = useState(profile.age !== null ? String(profile.age) : '');
  const [height, setHeight] = useState(
    profile.heightCm !== null ? String(profile.heightCm).replace('.', ',') : '',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [historyResetOpen, setHistoryResetOpen] = useState(false);
  const savedTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedTimer.current) window.clearTimeout(savedTimer.current);
    };
  }, []);

  const totals = useMemo(() => aggregate(records), [records]);

  const dirty =
    name.trim() !== profile.name ||
    (parseOptionalNumber(weight) ?? null) !== profile.weightKg ||
    (parseOptionalNumber(age) ?? null) !== profile.age ||
    (parseOptionalNumber(height) ?? null) !== profile.heightCm;

  const handleSave = () => {
    const nextErrors: Record<string, string> = {};
    const weightNum = parseOptionalNumber(weight);
    const ageNum = parseOptionalNumber(age);
    const heightNum = parseOptionalNumber(height);

    if (weightNum === null) {
      nextErrors.weight = 'Informe seu peso. Ele é obrigatório para estimar calorias.';
    } else if (Number.isNaN(weightNum) || weightNum < 20 || weightNum > 400) {
      nextErrors.weight = 'Informe um peso entre 20 e 400 kg.';
    }
    if (ageNum !== null && (Number.isNaN(ageNum) || ageNum < 10 || ageNum > 110)) {
      nextErrors.age = 'Informe uma idade entre 10 e 110 anos (opcional).';
    }
    if (
      heightNum !== null &&
      (Number.isNaN(heightNum) || heightNum < 100 || heightNum > 250)
    ) {
      nextErrors.height = 'Informe uma altura entre 100 e 250 cm (opcional).';
    }
    if (name.trim().length > 60) {
      nextErrors.name = 'Use no máximo 60 caracteres.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    updateProfile({
      name: name.trim(),
      weightKg: weightNum,
      age: ageNum,
      heightCm: heightNum,
    });
    setSavedAt(Date.now());
    if (savedTimer.current) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSavedAt(null), 2600);
  };

  const handleResetProfile = () => {
    updateProfile({
      name: '',
      weightKg: null,
      age: null,
      heightCm: null,
    });
    setName('');
    setWeight('');
    setAge('');
    setHeight('');
    setErrors({});
    setResetOpen(false);
  };

  const handleClearHistory = async () => {
    await clearHistory();
    setHistoryResetOpen(false);
  };

  const handleExportAll = () => {
    downloadJson('jumpvision-dados-locais.json', {
      app: 'JumpVision',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile,
      workoutCount: records.length,
      workouts: records,
    });
  };

  return (
    <div>
      <PageHeader
        eyebrow="PERFIL"
        title="Seus dados"
        subtitle="Usamos apenas o necessário para personalizar a saudação e estimar calorias. Nada é enviado para servidores e não há cadastro."
      />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="panel p-5 sm:p-6">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-lime/20 bg-lime/[0.08] text-lime">
              <UserRound className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-white">
                Informações pessoais
              </h2>
              <p className="text-xs text-mist">
                Salvos apenas neste dispositivo (localStorage).
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label htmlFor="profile-name" className="label">
                Nome ou apelido <span className="text-mist/50">(opcional)</span>
              </label>
              <input
                id="profile-name"
                type="text"
                autoComplete="nickname"
                maxLength={60}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (errors.name) setErrors(({ name: _n, ...rest }) => rest);
                }}
                placeholder="Como quer ser chamado?"
                className={clsx('input', errors.name && 'border-red-400/60')}
                aria-invalid={Boolean(errors.name)}
              />
              {errors.name && (
                <p className="mt-1.5 text-xs text-red-300">{errors.name}</p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-weight" className="label">
                  Peso corporal (kg){' '}
                  <span className="text-lime/80">· obrigatório para calorias</span>
                </label>
                <div className="relative">
                  <input
                    id="profile-weight"
                    inputMode="decimal"
                    autoComplete="off"
                    value={weight}
                    onChange={(event) => {
                      setWeight(event.target.value.replace(/[^0-9.,]/g, ''));
                      if (errors.weight) setErrors(({ weight: _w, ...rest }) => rest);
                    }}
                    placeholder="Ex.: 72"
                    className={clsx(
                      'input pr-12',
                      errors.weight && 'border-red-400/60',
                    )}
                    aria-invalid={Boolean(errors.weight)}
                    aria-describedby="profile-weight-help"
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs text-mist">
                    kg
                  </span>
                </div>
                {errors.weight ? (
                  <p className="mt-1.5 text-xs text-red-300">{errors.weight}</p>
                ) : (
                  <p
                    id="profile-weight-help"
                    className="mt-1.5 text-[11px] leading-relaxed text-mist/75"
                  >
                    Usado em kcal/min = MET × 3,5 × kg ÷ 200, somente no tempo
                    ativo.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="profile-age" className="label">
                  Idade <span className="text-mist/50">(opcional)</span>
                </label>
                <div className="relative">
                  <input
                    id="profile-age"
                    inputMode="numeric"
                    autoComplete="off"
                    value={age}
                    onChange={(event) => {
                      setAge(event.target.value.replace(/[^0-9]/g, ''));
                      if (errors.age) setErrors(({ age: _a, ...rest }) => rest);
                    }}
                    placeholder="Ex.: 32"
                    className={clsx('input pr-14', errors.age && 'border-red-400/60')}
                    aria-invalid={Boolean(errors.age)}
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs text-mist">
                    anos
                  </span>
                </div>
                {errors.age && (
                  <p className="mt-1.5 text-xs text-red-300">{errors.age}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="profile-height" className="label">
                  Altura <span className="text-mist/50">(opcional)</span>
                </label>
                <div className="relative sm:max-w-[calc(50%-0.5rem)]">
                  <input
                    id="profile-height"
                    inputMode="decimal"
                    autoComplete="off"
                    value={height}
                    onChange={(event) => {
                      setHeight(event.target.value.replace(/[^0-9.,]/g, ''));
                      if (errors.height) setErrors(({ height: _h, ...rest }) => rest);
                    }}
                    placeholder="Ex.: 175"
                    className={clsx(
                      'input pr-12',
                      errors.height && 'border-red-400/60',
                    )}
                    aria-invalid={Boolean(errors.height)}
                  />
                  <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs text-mist">
                    cm
                  </span>
                </div>
                {errors.height && (
                  <p className="mt-1.5 text-xs text-red-300">{errors.height}</p>
                )}
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty && savedAt === null}
              className="btn-primary min-w-[160px]"
            >
              {savedAt ? (
                <Check className="h-4 w-4" strokeWidth={2.5} />
              ) : (
                <Save className="h-4 w-4" />
              )}
              {savedAt ? 'Salvo' : 'Salvar alterações'}
            </button>
            {savedAt && !dirty && (
              <InlineSuccess>Perfil atualizado neste dispositivo</InlineSuccess>
            )}
            {dirty && (
              <span className="text-xs text-amber-100/80">
                Há alterações não salvas.
              </span>
            )}
          </div>

          <div className="mt-5 flex gap-3 rounded-2xl border border-white/[0.06] bg-ink-900/60 p-4">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-mist" />
            <p className="text-[11px] leading-relaxed text-mist">
              Alterações de peso valem para os próximos treinos. Treinos já
              registrados mantêm a estimativa calculada na época, pois guardamos
              apenas o resultado — não o peso usado em cada sessão.
            </p>
          </div>
        </section>

        <div className="space-y-4">
          <section className="panel p-5 sm:p-6">
            <p className="eyebrow mb-1.5">SEUS NÚMEROS</p>
            <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
              Resumo geral
            </h2>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <ProfileStat
                icon={<Zap className="h-4 w-4" />}
                label="Pulos confirmados"
                value={totals.jumps.toLocaleString('pt-BR')}
              />
              <ProfileStat
                icon={<Timer className="h-4 w-4" />}
                label="Tempo ativo"
                value={formatDurationShort(totals.activeMs)}
              />
              <ProfileStat
                icon={<Flame className="h-4 w-4" />}
                label="Calorias estimadas"
                value={`${Math.round(totals.calories)} kcal`}
              />
              <ProfileStat
                icon={<Weight className="h-4 w-4" />}
                label="Treinos concluídos"
                value={String(totals.workouts)}
              />
            </div>
          </section>

          <section className="panel p-5 sm:p-6">
            <div className="mb-3 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-lime" />
              <h2 className="font-display text-lg font-semibold tracking-[-0.02em] text-white">
                Privacidade e dados
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-mist">
              Perfil e ajustes ficam no armazenamento local do navegador ou do
              aplicativo; o histórico fica no IndexedDB do dispositivo. Você pode
              exportar ou apagar tudo a qualquer momento.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportAll}
                className="btn-secondary min-h-10 px-4 text-xs"
              >
                Exportar meus dados (JSON)
              </button>
              <Link to="/privacy" className="btn-ghost min-h-10 px-4 text-xs">
                Política de Privacidade
              </Link>
            </div>

            <div className="mt-5 space-y-2 border-t border-white/[0.07] pt-4">
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs text-mist transition hover:bg-white/[0.04] hover:text-white"
              >
                <span className="inline-flex items-center gap-2">
                  <Trash2 className="h-3.5 w-3.5" />
                  Apagar dados do perfil
                </span>
                <span className="text-mist/50">→</span>
              </button>
              {records.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHistoryResetOpen(true)}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-xs text-mist transition hover:bg-red-500/10 hover:text-red-200"
                >
                  <span className="inline-flex items-center gap-2">
                    <Trash2 className="h-3.5 w-3.5" />
                    Apagar histórico de treinos ({records.length})
                  </span>
                  <span className="text-mist/50">→</span>
                </button>
              )}
            </div>
          </section>
        </div>
      </div>

      <Dialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Apagar dados do perfil?"
        description="Nome, peso, idade e altura serão removidos deste dispositivo. Seu histórico de treinos será mantido."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setResetOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button type="button" onClick={handleResetProfile} className="btn-danger">
              <Trash2 className="h-4 w-4" />
              Apagar perfil
            </button>
          </>
        }
      />

      <Dialog
        open={historyResetOpen}
        onClose={() => setHistoryResetOpen(false)}
        title="Apagar histórico de treinos?"
        description="Todos os treinos registrados serão removidos permanentemente deste dispositivo. Essa ação não pode ser desfeita."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setHistoryResetOpen(false)}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleClearHistory()}
              className="btn-danger"
            >
              <Trash2 className="h-4 w-4" />
              Apagar histórico
            </button>
          </>
        }
      />
    </div>
  );
}

function ProfileStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-3.5">
      <div className="mb-2 flex items-center gap-1.5 text-mist">
        {icon}
        <span className="text-[10px] font-medium uppercase tracking-[0.1em]">
          {label}
        </span>
      </div>
      <p className="font-mono text-xl font-semibold tracking-[-0.04em] text-white">
        {value}
      </p>
    </div>
  );
}
