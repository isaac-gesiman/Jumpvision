import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  BarChart3,
  ChevronRight,
  Download,
  Flame,
  History,
  Play,
  Timer,
  Trash2,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { clsx } from 'clsx';
import { ExerciseGlyph } from '../components/ExerciseArt';
import {
  Dialog,
  HealthNotice,
  PageHeader,
  Segmented,
  Spinner,
} from '../components/ui';
import { EXERCISES } from '../constants/app';
import {
  aggregate,
  buildDailySeries,
  filterRecords,
  type ModeFilter,
  type PeriodFilter,
} from '../engine/statistics';
import { useHistory } from '../state/AppProviders';
import type { WorkoutRecord } from '../types';
import { downloadJson } from '../utils/download';
import {
  calibrationQualityLabel,
  TONE_CLASSES,
  TONE_DOT,
} from '../utils/labels';
import {
  formatClock,
  formatDateTime,
  formatDurationShort,
  relativeDayLabel,
} from '../utils/time';

const PERIOD_OPTIONS: Array<{ value: PeriodFilter; label: string }> = [
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: '90d', label: '90 dias' },
  { value: 'all', label: 'Tudo' },
];

const MODE_OPTIONS: Array<{ value: ModeFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'jump-rope', label: 'Pula Corda' },
  { value: 'shadow-rope', label: 'Polichinelo' },
];

function chartDays(period: PeriodFilter): number {
  switch (period) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    default:
      return 30;
  }
}

export function HistoryPage() {
  const { records, loading, error, refresh, deleteRecord, clearHistory } =
    useHistory();
  const [mode, setMode] = useState<ModeFilter>('all');
  const [period, setPeriod] = useState<PeriodFilter>('30d');
  const [deleteTarget, setDeleteTarget] = useState<WorkoutRecord | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = useMemo(
    () => filterRecords(records, mode, period),
    [records, mode, period],
  );
  const stats = useMemo(() => aggregate(filtered), [filtered]);
  const series = useMemo(() => {
    const days = chartDays(period);
    return buildDailySeries(records, days, mode).map((point) => ({
      ...point,
      jumpRopeActiveMin: Math.round(point.jumpRopeActiveMin * 10) / 10,
      shadowRopeActiveMin: Math.round(point.shadowRopeActiveMin * 10) / 10,
    }));
  }, [records, mode, period]);

  const hasAnyActiveInChart = series.some(
    (point) => point.jumpRopeActiveMin + point.shadowRopeActiveMin > 0,
  );

  const handleExport = () => {
    downloadJson('jumpvision-historico.json', {
      app: 'JumpVision',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      recordCount: records.length,
      records,
    });
  };

  const handleDelete = async () => {
    if (!deleteTarget || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await deleteRecord(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir o treino.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    try {
      await clearHistory();
      setClearOpen(false);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível limpar o histórico.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="HISTÓRICO LOCAL"
        title="Seus treinos"
        subtitle="Tudo o que você registrou fica somente neste dispositivo. Os dados abaixo são calculados a partir dos treinos realmente concluídos."
        right={
          <>
            <button
              type="button"
              onClick={handleExport}
              disabled={records.length === 0}
              className="icon-button"
              aria-label="Exportar histórico em JSON"
              title="Exportar histórico em JSON"
            >
              <Download className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setClearOpen(true)}
              disabled={records.length === 0}
              className="icon-button hover:border-red-400/30 hover:text-red-200"
              aria-label="Apagar todo o histórico"
              title="Apagar todo o histórico"
            >
              <Trash2 className="h-[18px] w-[18px]" />
            </button>
          </>
        }
      />

      {(error || actionError) && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-red-400/20 bg-red-500/10 p-4 text-xs leading-relaxed text-red-100">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            {actionError ?? error}
            {error && (
              <button
                type="button"
                onClick={() => void refresh()}
                className="ml-2 font-semibold underline underline-offset-2"
              >
                Tentar novamente
              </button>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="panel flex min-h-[260px] items-center justify-center">
          <Spinner label="Carregando histórico local…" />
        </div>
      ) : records.length === 0 ? (
        <EmptyHistory />
      ) : (
        <>
          {/* Filtros */}
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Segmented
              ariaLabel="Filtrar por modalidade"
              options={MODE_OPTIONS}
              value={mode}
              onChange={setMode}
            />
            <Segmented
              ariaLabel="Filtrar por período"
              options={PERIOD_OPTIONS}
              value={period}
              onChange={setPeriod}
            />
          </div>

          {/* Resumo */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <SummaryCard
              label="Treinos"
              value={String(stats.workouts)}
              icon={<History className="h-4 w-4" />}
            />
            <SummaryCard
              label="Pulos confirmados"
              value={stats.jumps.toLocaleString('pt-BR')}
              icon={<Zap className="h-4 w-4" />}
              accent
            />
            <SummaryCard
              label="Tempo ativo"
              value={formatDurationShort(stats.activeMs)}
              icon={<Timer className="h-4 w-4" />}
              accent
            />
            <SummaryCard
              label="Calorias estimadas"
              value={`${Math.round(stats.calories)} kcal`}
              icon={<Flame className="h-4 w-4" />}
            />
            <SummaryCard
              label="Cadência média"
              value={
                stats.avgCadence > 0 ? `${Math.round(stats.avgCadence)}/min` : '—'
              }
              icon={<TrendingUp className="h-4 w-4" />}
            />
            <SummaryCard
              label="Maior sequência"
              value={stats.longestStreak > 0 ? String(stats.longestStreak) : '—'}
              icon={<Trophy className="h-4 w-4" />}
            />
          </section>

          {/* Gráfico */}
          <section className="panel mt-4 p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow mb-1.5">EVOLUÇÃO</p>
                <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
                  Tempo ativo por dia
                </h2>
                <p className="mt-1 text-xs text-mist">
                  Minutos ativos somados por dia ({chartDays(period)} dias
                  {period === 'all' ? ' mais recentes' : ''}).
                </p>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-mist">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-lime" />
                  Pula Corda
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-electric" />
                  Polichinelo
                </span>
              </div>
            </div>

            <div className="relative h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={series}
                  margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
                  barCategoryGap="26%"
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(255,255,255,0.06)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'rgba(244,247,241,0.45)', fontSize: 10 }}
                    interval="preserveStartEnd"
                    minTickGap={22}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'rgba(244,247,241,0.45)', fontSize: 10 }}
                    width={34}
                    allowDecimals={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.045)' }}
                    contentStyle={{
                      background: '#0a1018',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: 14,
                      fontSize: 12,
                      boxShadow: '0 18px 40px rgba(0,0,0,0.45)',
                    }}
                    labelStyle={{ color: '#9aa7b8', marginBottom: 4 }}
                    itemStyle={{ color: '#f4f7f1', padding: 0 }}
                  />
                  <Bar
                    dataKey="jumpRopeActiveMin"
                    name="Pula Corda"
                    stackId="active"
                    fill="#c6ff3d"
                    unit=" min"
                    maxBarSize={26}
                  />
                  <Bar
                    dataKey="shadowRopeActiveMin"
                    name="Polichinelo"
                    stackId="active"
                    fill="#57d8ff"
                    unit=" min"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
              {!hasAnyActiveInChart && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <p className="rounded-full border border-white/[0.08] bg-ink-900/85 px-4 py-2 text-xs text-mist">
                    Nenhum tempo ativo registrado neste período.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Lista de treinos */}
          <section className="mt-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
                Treinos registrados
              </h2>
              <span className="font-mono text-[11px] text-mist">
                {filtered.length} de {records.length}
              </span>
            </div>

            {filtered.length === 0 ? (
              <div className="panel flex flex-col items-center justify-center px-6 py-12 text-center">
                <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.03] text-mist">
                  <BarChart3 className="h-5 w-5" />
                </span>
                <p className="font-display text-lg font-semibold text-white">
                  Nenhum treino neste filtro
                </p>
                <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-mist">
                  Ajuste a modalidade ou o período para ver outros treinos
                  registrados.
                </p>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {filtered.map((record) => (
                  <HistoryRow
                    key={record.id}
                    record={record}
                    onDelete={() => {
                      setActionError(null);
                      setDeleteTarget(record);
                    }}
                  />
                ))}
              </ul>
            )}
          </section>

          <div className="mt-8 space-y-4">
            <HealthNotice compact />
          </div>
        </>
      )}

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!busy) setDeleteTarget(null);
        }}
        title="Excluir este treino?"
        description="O registro será removido permanentemente do histórico local. Essa ação não pode ser desfeita."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={busy}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={busy}
              className="btn-danger"
            >
              {busy ? <Spinner /> : <Trash2 className="h-4 w-4" />}
              Excluir
            </button>
          </>
        }
      >
        {deleteTarget && (
          <div className="rounded-2xl border border-white/[0.06] bg-ink-900/70 p-4 text-sm">
            <p className="font-medium text-white">
              {EXERCISES[deleteTarget.mode].name} · {deleteTarget.jumps} pulos
            </p>
            <p className="mt-1 text-xs text-mist">
              {formatDateTime(deleteTarget.startedAt)} ·{' '}
              {formatClock(deleteTarget.activeMs)} ativos
            </p>
          </div>
        )}
      </Dialog>

      <Dialog
        open={clearOpen}
        onClose={() => {
          if (!busy) setClearOpen(false);
        }}
        title="Apagar todo o histórico?"
        description={`Os ${records.length} treinos registrados neste dispositivo serão removidos permanentemente. Perfil e ajustes não serão alterados.`}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setClearOpen(false)}
              disabled={busy}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleClear()}
              disabled={busy}
              className="btn-danger"
            >
              {busy ? <Spinner /> : <Trash2 className="h-4 w-4" />}
              Apagar tudo
            </button>
          </>
        }
      >
        <div className="rounded-2xl border border-white/[0.06] bg-ink-900/70 p-4 text-xs leading-relaxed text-mist">
          Dica: se quiser guardar uma cópia antes, feche esta janela e use o botão
          de exportar (ícone de download) no topo da página.
        </div>
      </Dialog>
    </div>
  );
}

function EmptyHistory() {
  return (
    <div className="panel relative overflow-hidden px-6 py-14 text-center sm:py-20">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-[radial-gradient(ellipse_at_top,rgba(198,255,61,0.09),transparent_65%)]"
        aria-hidden="true"
      />
      <div className="relative mx-auto max-w-md">
        <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-[22px] border border-lime/20 bg-lime/[0.08] text-lime">
          <BarChart3 className="h-7 w-7" />
        </span>
        <h2 className="font-display text-2xl font-semibold tracking-[-0.03em] text-white">
          Nenhum treino registrado ainda
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-mist">
          Quando você concluir um treino de Pula Corda ou Polichinelo, ele
          aparecerá aqui com saltos confirmados, tempo ativo, calorias estimadas
          e qualidade do rastreamento.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
          <Link to="/setup/jump-rope" className="btn-primary">
            <Play className="h-4 w-4 fill-current" />
            Treinar Pula Corda
          </Link>
          <Link to="/setup/shadow-rope" className="btn-secondary">
            <Play className="h-4 w-4 fill-current" />
            Treinar Polichinelo
          </Link>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon,
  accent = false,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={clsx(
        'rounded-2xl border p-4',
        accent
          ? 'border-lime/15 bg-lime/[0.045]'
          : 'border-white/[0.06] bg-white/[0.025]',
      )}
    >
      <div className="mb-2.5 flex items-center gap-1.5 text-mist">
        {icon}
        <span className="text-[10px] font-medium uppercase tracking-[0.12em]">
          {label}
        </span>
      </div>
      <p className="font-mono text-xl font-semibold tracking-[-0.04em] text-white sm:text-2xl">
        {value}
      </p>
    </div>
  );
}

function HistoryRow({
  record,
  onDelete,
}: {
  record: WorkoutRecord;
  onDelete: () => void;
}) {
  const meta = EXERCISES[record.mode];
  const quality = record.trackingQuality;
  const qualityTone =
    quality >= 0.75 ? 'lime' : quality >= 0.5 ? 'cyan' : 'amber';

  return (
    <li className="group panel-soft flex flex-col gap-4 p-4 transition hover:border-white/[0.1] hover:bg-white/[0.035] sm:flex-row sm:items-center sm:gap-5 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <span
          className={clsx(
            'flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border',
            record.mode === 'jump-rope'
              ? 'border-lime/20 bg-lime/[0.08] text-lime'
              : 'border-electric/20 bg-electric/[0.08] text-electric',
          )}
        >
          <ExerciseGlyph mode={record.mode} className="h-8 w-8" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="font-display text-base font-semibold leading-tight text-white">
              {meta.name}
            </p>
            <span className="text-[11px] text-mist/70">
              {relativeDayLabel(record.startedAt)} ·{' '}
              {formatDateTime(record.startedAt)}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] text-mist">
            <span className="inline-flex items-center gap-1 text-white/85">
              <Zap className="h-3 w-3 text-lime/80" />
              {record.jumps} pulos
            </span>
            <span className="inline-flex items-center gap-1">
              <Timer className="h-3 w-3" />
              {formatClock(record.activeMs)} ativos
            </span>
            <span className="inline-flex items-center gap-1">
              <Flame className="h-3 w-3" />
              {Math.round(record.calories)} kcal
            </span>
            {record.avgJumpsPerMinute > 0 && (
              <span className="hidden items-center gap-1 sm:inline-flex">
                <TrendingUp className="h-3 w-3" />
                {Math.round(record.avgJumpsPerMinute)}/min
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em]',
                TONE_CLASSES[qualityTone],
              )}
            >
              <span
                className={clsx('h-1 w-1 rounded-full', TONE_DOT[qualityTone])}
              />
              Rastreio {Math.round(quality * 100)}%
            </span>
            <span className="inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-mist">
              Calibração {calibrationQualityLabel(record.calibrationQuality)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.055] pt-3 sm:border-t-0 sm:pt-0">
        <span className="font-mono text-[11px] text-mist sm:hidden">
          Total {formatClock(record.totalMs)}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onDelete}
            className="icon-button h-9 w-9 hover:border-red-400/30 hover:text-red-200"
            aria-label={`Excluir treino de ${meta.name} em ${formatDateTime(record.startedAt)}`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <Link
            to={`/result/${record.id}`}
            className="inline-flex min-h-9 items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] pl-3.5 pr-2.5 text-xs font-semibold text-white transition hover:border-lime/30 hover:bg-lime/10 hover:text-lime"
          >
            Ver resultado
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </li>
  );
}
