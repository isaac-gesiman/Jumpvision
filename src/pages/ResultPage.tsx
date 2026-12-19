import { motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Clock,
  Download,
  Flame,
  History,
  Info,
  RotateCcw,
  ShieldCheck,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { clsx } from 'clsx';
import { ExerciseGlyph } from '../components/ExerciseArt';
import {
  CaloriesNote,
  HealthNotice,
  PageHeader,
  Spinner,
} from '../components/ui';
import { EXERCISES, MET_REFERENCES } from '../constants/app';
import { useHistory } from '../state/AppProviders';
import type { WorkoutRecord } from '../types';
import { downloadJson } from '../utils/download';
import { calibrationQualityLabel } from '../utils/labels';
import { formatClock, formatDateTime } from '../utils/time';

interface ResultLocationState {
  record?: WorkoutRecord;
}

export function ResultPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navState = (location.state ?? null) as ResultLocationState | null;
  const { records, loading } = useHistory();

  const record =
    records.find((item) => item.id === id) ??
    (navState?.record && navState.record.id === id ? navState.record : null);

  if (loading && !record) {
    return (
      <div className="flex min-h-[50dvh] items-center justify-center">
        <Spinner label="Carregando resultado…" />
      </div>
    );
  }

  if (!record) {
    return (
      <div>
        <PageHeader
          eyebrow="RESULTADO"
          title="Treino não encontrado"
          subtitle="Este resultado não está mais no histórico local deste dispositivo."
        />
        <Link to="/history" className="btn-secondary">
          <History className="h-4 w-4" />
          Ir para o histórico
        </Link>
      </div>
    );
  }

  const meta = EXERCISES[record.mode];
  const totalMs = Math.max(1, record.totalMs);
  const activePct = clampPct((record.activeMs / totalMs) * 100);
  const restPct = clampPct((record.restMs / totalMs) * 100);
  const pausePct = clampPct((record.pauseMs / totalMs) * 100);
  const unclassifiedMs = Math.max(
    0,
    record.totalMs - record.activeMs - record.restMs - record.pauseMs,
  );
  const unclassifiedPct = clampPct((unclassifiedMs / totalMs) * 100);

  return (
    <div>
      <PageHeader
        eyebrow="RESULTADO DO TREINO"
        title="Treino concluído"
        subtitle={`${meta.name} · ${formatDateTime(record.startedAt)}`}
        right={
          <span className="chip chip-active hidden sm:inline-flex">
            <Check className="h-3.5 w-3.5" />
            Salvo no dispositivo
          </span>
        }
      />

      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
        className={clsx(
          'relative overflow-hidden rounded-[30px] border p-5 sm:p-8',
          record.mode === 'jump-rope'
            ? 'border-lime/20 bg-[linear-gradient(150deg,rgba(198,255,61,0.10),rgba(8,13,20,0.94)_48%)]'
            : 'border-electric/20 bg-[linear-gradient(150deg,rgba(87,216,255,0.09),rgba(8,13,20,0.94)_48%)]',
        )}
      >
        <div
          className={clsx(
            'pointer-events-none absolute -right-16 -top-20 h-72 w-72 opacity-[0.13]',
            record.mode === 'jump-rope' ? 'text-lime' : 'text-electric',
          )}
          aria-hidden="true"
        >
          <ExerciseGlyph mode={record.mode} className="h-full w-full" />
        </div>

        <div className="relative grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <div className="mb-5 flex items-center gap-3">
              <span
                className={clsx(
                  'flex h-11 w-11 items-center justify-center rounded-2xl border',
                  record.mode === 'jump-rope'
                    ? 'border-lime/25 bg-lime/10 text-lime'
                    : 'border-electric/25 bg-electric/10 text-electric',
                )}
              >
                <ExerciseGlyph mode={record.mode} className="h-7 w-7" />
              </span>
              <div>
                <p className="font-display text-lg font-semibold leading-tight text-white">
                  {meta.name}
                </p>
                <p className="text-xs text-mist">{meta.tagline}</p>
              </div>
            </div>

            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.22em] text-mist">
              Saltos confirmados
            </p>
            <p className="mt-2 font-mono text-[76px] font-semibold leading-[0.85] tracking-[-0.08em] text-white sm:text-[108px]">
              {record.jumps.toLocaleString('pt-BR')}
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
              <span
                className={clsx(
                  'chip',
                  record.mode === 'jump-rope'
                    ? 'border-lime/25 bg-lime/10 text-lime'
                    : 'border-electric/25 bg-electric/10 text-electric',
                )}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                {record.avgJumpsPerMinute > 0
                  ? `${Math.round(record.avgJumpsPerMinute)} pulos/min`
                  : 'Sem pulos confirmados'}
              </span>
              <span className="chip">
                <Trophy className="h-3.5 w-3.5" />
                Sequência máxima {record.longestStreak}
              </span>
              <span className="chip">
                <Clock className="h-3.5 w-3.5" />
                {formatClock(record.totalMs)} no total
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <HeroStat
              icon={<Timer className="h-4 w-4" />}
              label="Tempo ativo"
              value={formatClock(record.activeMs)}
              hint="Apenas em movimento"
              highlight
            />
            <HeroStat
              icon={<Flame className="h-4 w-4" />}
              label="Calorias estimadas"
              value={`${Math.round(record.calories)} kcal`}
              hint={`MET médio ${record.metEstimate.toFixed(1)}`}
              highlight
            />
            <HeroStat
              icon={<Clock className="h-4 w-4" />}
              label="Tempo total"
              value={formatClock(record.totalMs)}
              hint="Inclui descanso e pausas"
            />
            <HeroStat
              icon={<Zap className="h-4 w-4" />}
              label="Cadência média"
              value={
                record.avgJumpsPerMinute > 0
                  ? `${Math.round(record.avgJumpsPerMinute)}/min`
                  : '—'
              }
              hint={
                record.peakCadence > 0
                  ? `Pico de ${Math.round(record.peakCadence)}/min`
                  : 'Sem cadência registrada'
              }
            />
          </div>
        </div>
      </motion.section>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Distribuição do tempo */}
        <section className="panel p-5 sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <p className="eyebrow mb-1.5">CRONÔMETROS INDEPENDENTES</p>
              <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
                Como o tempo foi distribuído
              </h2>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.03] text-mist">
              <Timer className="h-4 w-4" />
            </span>
          </div>

          <div className="flex h-3.5 overflow-hidden rounded-full bg-white/[0.06] ring-1 ring-inset ring-white/[0.05]">
            <div
              className="h-full bg-lime transition-all"
              style={{ width: `${activePct}%` }}
              title={`Ativo ${formatClock(record.activeMs)}`}
            />
            <div
              className="h-full bg-electric/70 transition-all"
              style={{ width: `${restPct}%` }}
              title={`Descanso ${formatClock(record.restMs)}`}
            />
            <div
              className="h-full bg-amber-300/60 transition-all"
              style={{ width: `${pausePct}%` }}
              title={`Pausas ${formatClock(record.pauseMs)}`}
            />
            <div
              className="h-full bg-white/15 transition-all"
              style={{ width: `${unclassifiedPct}%` }}
              title={`Preparação/rastreio ${formatClock(unclassifiedMs)}`}
            />
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
            <BreakdownItem
              color="bg-lime"
              label="Ativo"
              value={formatClock(record.activeMs)}
              pct={activePct}
            />
            <BreakdownItem
              color="bg-electric/70"
              label="Descanso"
              value={formatClock(record.restMs)}
              pct={restPct}
            />
            <BreakdownItem
              color="bg-amber-300/60"
              label="Pausa manual"
              value={formatClock(record.pauseMs)}
              pct={pausePct}
            />
            <BreakdownItem
              color="bg-white/20"
              label="Preparação/rastreio"
              value={formatClock(unclassifiedMs)}
              pct={unclassifiedPct}
            />
          </dl>

          <div className="mt-5 rounded-2xl border border-white/[0.06] bg-ink-900/60 p-4">
            <div className="flex gap-3">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-mist" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-mist">
                O <strong className="font-semibold text-white/85">tempo total</strong>{' '}
                sempre avança até o encerramento — inclusive em descanso, pausas e
                perda de rastreamento. O{' '}
                <strong className="font-semibold text-white/85">tempo ativo</strong>{' '}
                só conta a partir do primeiro salto confirmado e para após 1,5 s sem
                novos saltos. As calorias usam apenas o tempo ativo.
              </p>
            </div>
          </div>
        </section>

        {/* Qualidade e detalhes */}
        <section className="panel p-5 sm:p-6">
          <p className="eyebrow mb-1.5">QUALIDADE DA LEITURA</p>
          <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
            Confiança do treino
          </h2>

          <div className="mt-5 space-y-4">
            <QualityBar
              label="Rastreamento médio"
              value={record.trackingQuality}
              display={`${Math.round(record.trackingQuality * 100)}%`}
              hint={qualityHint(record.trackingQuality)}
            />
            <QualityBar
              label="Calibração inicial"
              value={record.calibrationQuality}
              display={calibrationQualityLabel(record.calibrationQuality)}
              hint="Linha de base capturada no início do treino (calibração guiada ou automática)"
            />
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-white/[0.07] pt-5">
            <DetailItem label="Descansos" value={String(record.restPeriodCount)} />
            <DetailItem label="Pausas manuais" value={String(record.pauseCount)} />
            <DetailItem
              label="Intensidade"
              value={`${Math.round(record.intensity * 100)}%`}
            />
            <DetailItem
              label="Faixa MET da modalidade"
              value={`${formatMet(meta.metRange.min)}–${formatMet(meta.metRange.max)}`}
            />
          </dl>

          {record.jumps < 3 && (
            <p className="mt-5 rounded-2xl border border-amber-300/15 bg-amber-300/[0.05] p-3.5 text-xs leading-relaxed text-amber-50/80">
              <Target className="mr-1.5 inline h-3.5 w-3.5" />
              Poucos saltos foram confirmados. Cadência e calorias só são
              calculadas com confiança a partir de sequências reais de salto.
            </p>
          )}
        </section>
      </div>

      {/* Ações */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Link to={`/setup/${record.mode}`} className="btn-primary">
          <RotateCcw className="h-4 w-4" />
          Treinar novamente
        </Link>
        <Link to="/history" className="btn-secondary">
          <History className="h-4 w-4" />
          Ver histórico
        </Link>
        <button
          type="button"
          onClick={() =>
            downloadJson(`jumpvision-${record.id}.json`, record)
          }
          className="btn-secondary"
        >
          <Download className="h-4 w-4" />
          Baixar resultado (JSON)
        </button>
        <Link
          to="/"
          className="btn-ghost sm:ml-auto"
        >
          Voltar ao início
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <div className="panel-soft p-5">
          <h3 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-lime" />
            Privacidade do treino
          </h3>
          <p className="text-xs leading-relaxed text-mist">
            Este resultado foi salvo apenas no armazenamento local do seu
            dispositivo (IndexedDB). Nenhuma imagem, vídeo ou estatística foi
            enviada para servidores. Você pode apagar este e outros treinos em{' '}
            <Link
              to="/history"
              className="text-white underline decoration-white/25 underline-offset-2"
            >
              Histórico
            </Link>{' '}
            ou em{' '}
            <Link
              to="/settings"
              className="text-white underline decoration-white/25 underline-offset-2"
            >
              Ajustes
            </Link>
            .
          </p>
        </div>
        <div className="panel-soft p-5">
          <h3 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-white">
            <Info className="h-4 w-4 text-mist" />
            Referências de intensidade (MET)
          </h3>
          <ul className="space-y-2">
            {MET_REFERENCES.map((reference) => (
              <li
                key={reference}
                className="text-[11px] leading-relaxed text-mist/85"
              >
                {reference}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] leading-relaxed text-mist/70">
            A estimativa usa a fórmula kcal/min = MET × 3,5 × peso(kg) ÷ 200,
            aplicada somente ao tempo ativo. O MET varia com a cadência, a
            regularidade e a qualidade do movimento.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <HealthNotice />
        <CaloriesNote compact />
      </div>
    </div>
  );
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

function formatMet(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

function qualityHint(value: number): string {
  if (value >= 0.85) return 'Corpo inteiro bem visível durante o treino';
  if (value >= 0.65) return 'Boa visibilidade com pequenas oscilações';
  if (value >= 0.4) return 'Visibilidade irregular durante o treino';
  return 'Rastreamento fraco: revise enquadramento e iluminação';
}

function HeroStat({
  icon,
  label,
  value,
  hint,
  highlight = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={clsx(
        'rounded-2xl border p-4',
        highlight
          ? 'border-white/[0.1] bg-white/[0.055]'
          : 'border-white/[0.06] bg-white/[0.028]',
      )}
    >
      <p className="mb-3 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-mist">
        {icon}
        {label}
      </p>
      <p className="font-mono text-2xl font-semibold leading-none tracking-[-0.05em] text-white sm:text-[28px]">
        {value}
      </p>
      <p className="mt-2 text-[11px] leading-snug text-mist/75">{hint}</p>
    </div>
  );
}

function BreakdownItem({
  color,
  label,
  value,
  pct,
}: {
  color: string;
  label: string;
  value: string;
  pct: number;
}) {
  return (
    <div>
      <dt className="mb-1.5 flex items-center gap-2 text-[11px] text-mist">
        <span className={clsx('h-2 w-2 shrink-0 rounded-full', color)} />
        {label}
      </dt>
      <dd className="font-mono text-base font-semibold tracking-[-0.03em] text-white">
        {value}
        <span className="ml-1.5 font-sans text-[10px] font-normal text-mist/70">
          {Math.round(pct)}%
        </span>
      </dd>
    </div>
  );
}

function QualityBar({
  label,
  value,
  display,
  hint,
}: {
  label: string;
  value: number;
  display: string;
  hint: string;
}) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  const tone =
    pct >= 75 ? 'bg-lime' : pct >= 50 ? 'bg-electric' : 'bg-amber-300';
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <span className="text-xs font-medium text-white/85">{label}</span>
        <span className="font-mono text-xs font-semibold text-white">
          {display}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className={clsx('h-full rounded-full transition-all', tone)}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-mist/75">{hint}</p>
    </div>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="stat-label mb-1">{label}</dt>
      <dd className="font-mono text-lg font-semibold tracking-[-0.03em] text-white">
        {value}
      </dd>
    </div>
  );
}
