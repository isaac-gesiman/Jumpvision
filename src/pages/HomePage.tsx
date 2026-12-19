import { motion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  CircleGauge,
  Flame,
  History,
  Play,
  Settings2,
  ShieldCheck,
  Timer,
  UserRound,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { clsx } from 'clsx';
import { Brand } from '../components/Brand';
import { ExerciseGlyph, HeroFigure } from '../components/ExerciseArt';
import { InstallAppCard } from '../components/InstallAppCard';
import { CaloriesNote, HealthNotice, PrivacyBadge } from '../components/ui';
import { EXERCISES } from '../constants/app';
import { aggregate, buildDailySeries, recordsLast7Days } from '../engine/statistics';
import { useHistory, useProfile } from '../state/AppProviders';
import type { ExerciseMode, WorkoutRecord } from '../types';
import {
  formatClock,
  formatDateTime,
  formatDurationShort,
} from '../utils/time';

const MODES: ExerciseMode[] = ['jump-rope', 'shadow-rope'];

export function HomePage() {
  const { records, loading } = useHistory();
  const { profile } = useProfile();
  const weeklyRecords = recordsLast7Days(records);
  const weekly = aggregate(weeklyRecords);
  const lastWorkout = records[0] ?? null;
  const weekSeries = buildDailySeries(records, 7);
  const maxActive = Math.max(1, ...weekSeries.map((point) => point.activeMin));
  const firstName = profile.name.trim().split(/\s+/)[0];

  return (
    <div>
      <div className="mb-8 flex items-center justify-between md:hidden">
        <Brand />
        <div className="flex items-center gap-2">
          <Link to="/profile" className="icon-button" aria-label="Perfil">
            <UserRound className="h-[18px] w-[18px]" />
          </Link>
          <Link to="/settings" className="icon-button" aria-label="Ajustes">
            <Settings2 className="h-[18px] w-[18px]" />
          </Link>
        </div>
      </div>

      {/* HERO */}
      <section className="relative overflow-hidden pb-10 pt-2 sm:pb-14 sm:pt-4">
        <div className="grid items-center gap-10 lg:grid-cols-[1.08fr_0.92fr]">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.2, 0.8, 0.2, 1] }}
            className="relative z-10"
          >
            <div className="mb-5 flex flex-wrap items-center gap-2">
              <PrivacyBadge />
              <span className="chip">
                <CircleGauge className="h-3.5 w-3.5" />
                33 pontos corporais
              </span>
            </div>

            <h1 className="max-w-[700px] font-display text-[44px] font-semibold leading-[0.98] tracking-[-0.055em] text-white sm:text-6xl lg:text-[72px]">
              {firstName ? (
                <>
                  Vamos, {firstName}.
                  <br />
                  <span className="text-lime">Cada salto,</span>
                  <br />
                  confirmado.
                </>
              ) : (
                <>
                  Cada salto,
                  <br />
                  <span className="text-lime">confirmado.</span>
                </>
              )}
            </h1>

            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-mist sm:text-base">
              Visão computacional no seu dispositivo para acompanhar pula corda e
              polichinelo em tempo real. Só conta o que o corpo confirma.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a href="#modalidades" className="btn-primary min-w-[190px]">
                <Play className="h-4 w-4 fill-current" />
                Iniciar treino
              </a>
              <Link to="/history" className="btn-secondary">
                <History className="h-4 w-4" />
                Ver histórico
              </Link>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-mist/80">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-lime/80" />
                Sem cadastro
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-lime/80" />
                Tempo ativo separado do total
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Flame className="h-3.5 w-3.5 text-lime/80" />
                Calorias só em atividade
              </span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.96, rotate: 1 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.7, delay: 0.08, ease: [0.2, 0.8, 0.2, 1] }}
            className="relative mx-auto hidden w-full max-w-[460px] sm:block"
          >
            <div className="absolute inset-8 rounded-full bg-lime/[0.06] blur-3xl" />
            <HeroFigure className="relative w-full drop-shadow-[0_30px_60px_rgba(0,0,0,0.5)]" />
          </motion.div>
        </div>
      </section>

      {/* MODALIDADES */}
      <section id="modalidades" className="scroll-mt-6 pb-12">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="eyebrow mb-2">ESCOLHA O TREINO</p>
            <h2 className="section-title">Duas modalidades. A mesma precisão.</h2>
          </div>
          <span className="hidden text-xs text-mist sm:block">
            Câmera + IA local
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {MODES.map((mode, index) => {
            const meta = EXERCISES[mode];
            return (
              <motion.div
                key={mode}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-60px' }}
                transition={{ duration: 0.45, delay: index * 0.07 }}
              >
                <Link
                  to={`/setup/${mode}`}
                  className={clsx(
                    'group relative flex min-h-[310px] flex-col overflow-hidden rounded-[28px] border p-6 transition duration-300 sm:p-7',
                    mode === 'jump-rope'
                      ? 'border-lime/20 bg-[linear-gradient(145deg,rgba(198,255,61,0.085),rgba(10,16,25,0.9)_46%)] hover:border-lime/40'
                      : 'border-electric/15 bg-[linear-gradient(145deg,rgba(87,216,255,0.075),rgba(10,16,25,0.92)_46%)] hover:border-electric/35',
                  )}
                >
                  <div
                    className={clsx(
                      'pointer-events-none absolute -right-6 -top-8 h-56 w-56 transition duration-500 group-hover:scale-105 group-hover:rotate-2',
                      mode === 'jump-rope' ? 'text-lime' : 'text-electric',
                    )}
                    aria-hidden="true"
                  >
                    <ExerciseGlyph mode={mode} className="h-full w-full opacity-[0.16]" />
                  </div>

                  <div className="relative flex items-start justify-between">
                    <div>
                      <p
                        className={clsx(
                          'eyebrow mb-3',
                          mode === 'jump-rope' ? 'text-lime/80' : 'text-electric/80',
                        )}
                      >
                        {meta.eyebrow}
                      </p>
                      <h3 className="font-display text-[34px] font-semibold leading-none tracking-[-0.04em] text-white sm:text-[40px]">
                        {meta.name}
                      </h3>
                      <p className="mt-2 text-sm font-medium text-white/75">
                        {meta.tagline}
                      </p>
                    </div>
                    <span
                      className={clsx(
                        'flex h-11 w-11 items-center justify-center rounded-full border transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5',
                        mode === 'jump-rope'
                          ? 'border-lime/25 bg-lime/10 text-lime'
                          : 'border-electric/25 bg-electric/10 text-electric',
                      )}
                    >
                      <ArrowUpRight className="h-5 w-5" />
                    </span>
                  </div>

                  <p className="relative mt-7 max-w-[430px] text-sm leading-relaxed text-mist">
                    {meta.description}
                  </p>

                  <div className="relative mt-auto flex items-end justify-between gap-4 pt-7">
                    <div className="flex flex-wrap gap-2">
                      <span
                        className={clsx(
                          'chip',
                          mode === 'jump-rope'
                            ? 'border-lime/20 bg-lime/[0.06] text-lime/90'
                            : 'border-electric/20 bg-electric/[0.06] text-electric/90',
                        )}
                      >
                        <Flame className="h-3.5 w-3.5" />
                        {meta.metLabel}
                      </span>
                      <span className="chip">Corpo inteiro</span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-white">
                      Treinar
                      <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* ÚLTIMO TREINO + SEMANA */}
      <section className="grid gap-4 pb-10 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="panel p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="eyebrow mb-1.5">ÚLTIMO TREINO</p>
              <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
                Seu ritmo mais recente
              </h2>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.03] text-mist">
              <Timer className="h-4.5 w-4.5" />
            </span>
          </div>

          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-white/[0.035]" />
          ) : lastWorkout ? (
            <LastWorkoutCard record={lastWorkout} />
          ) : (
            <div className="flex min-h-[190px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.018] px-6 text-center">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-lime/10 text-lime">
                <Play className="h-5 w-5 fill-current" />
              </span>
              <p className="font-display text-lg font-semibold text-white">
                Seu primeiro treino começa aqui
              </p>
              <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-mist">
                Escolha uma modalidade acima. Os resultados reais aparecerão
                neste espaço depois que você encerrar o treino.
              </p>
            </div>
          )}
        </div>

        <div className="panel p-5 sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <p className="eyebrow mb-1.5">ÚLTIMOS 7 DIAS</p>
              <h2 className="font-display text-xl font-semibold tracking-[-0.025em] text-white">
                Sua semana em movimento
              </h2>
            </div>
            <Link
              to="/history"
              className="inline-flex items-center gap-1 text-xs font-medium text-mist transition hover:text-white"
            >
              Detalhes
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <WeekStat
              label="Tempo ativo"
              value={formatDurationShort(weekly.activeMs)}
              icon={<Timer className="h-3.5 w-3.5" />}
            />
            <WeekStat
              label="Pulos"
              value={weekly.jumps.toLocaleString('pt-BR')}
              icon={<Zap className="h-3.5 w-3.5" />}
            />
            <WeekStat
              label="Calorias"
              value={`${Math.round(weekly.calories)} kcal`}
              icon={<Flame className="h-3.5 w-3.5" />}
            />
            <WeekStat
              label="Treinos"
              value={String(weekly.workouts)}
              icon={<CalendarDays className="h-3.5 w-3.5" />}
            />
          </div>

          <div className="mt-5 rounded-2xl border border-white/[0.055] bg-ink-900/55 p-4">
            <div className="flex h-24 items-end justify-between gap-2" aria-hidden="true">
              {weekSeries.map((point) => {
                const height = point.activeMin > 0 ? Math.max(8, (point.activeMin / maxActive) * 100) : 3;
                return (
                  <div key={point.dayKey} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                    <div className="relative flex w-full max-w-[26px] flex-1 items-end">
                      <div
                        className={clsx(
                          'w-full rounded-t-md transition-all',
                          point.jumps > 0
                            ? 'bg-gradient-to-t from-lime/45 to-lime'
                            : 'bg-white/[0.07]',
                        )}
                        style={{ height: `${height}%` }}
                      />
                    </div>
                    <span className="font-mono text-[8px] uppercase tracking-wider text-mist/60">
                      {new Intl.DateTimeFormat('pt-BR', { weekday: 'narrow' })
                        .format(new Date(`${point.dayKey}T12:00:00`))
                        .replace('.', '')}
                    </span>
                  </div>
                );
              })}
            </div>
            {weekly.workouts === 0 && (
              <p className="mt-3 text-center text-xs text-mist/70">
                Sem treinos registrados nos últimos 7 dias.
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="space-y-4 pb-4">
        <HealthNotice compact />
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-[11px] text-mist/60">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            Câmera e dados permanecem no seu dispositivo
          </span>
          <Link to="/privacy" className="underline decoration-white/20 underline-offset-4 hover:text-white">
            Política de Privacidade
          </Link>
        </div>
        <CaloriesNote />
        <InstallAppCard />
      </div>
    </div>
  );
}

function WeekStat({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.055] bg-white/[0.022] p-3.5">
      <div className="mb-2 flex items-center gap-1.5 text-mist">
        {icon}
        <span className="text-[10px] font-medium uppercase tracking-wider">
          {label}
        </span>
      </div>
      <p className="font-mono text-lg font-semibold tracking-[-0.04em] text-white">
        {value}
      </p>
    </div>
  );
}

function LastWorkoutCard({ record }: { record: WorkoutRecord }) {
  const meta = EXERCISES[record.mode];
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-ink-900/55 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className={clsx(
              'flex h-11 w-11 items-center justify-center rounded-2xl border',
              record.mode === 'jump-rope'
                ? 'border-lime/20 bg-lime/[0.08] text-lime'
                : 'border-electric/20 bg-electric/[0.08] text-electric',
            )}
          >
            <ExerciseGlyph mode={record.mode} className="h-8 w-8" />
          </span>
          <div>
            <p className="font-display text-lg font-semibold leading-tight text-white">
              {meta.name}
            </p>
            <p className="mt-0.5 text-xs text-mist">{formatDateTime(record.startedAt)}</p>
          </div>
        </div>
        <span className="chip hidden sm:inline-flex">
          {record.avgJumpsPerMinute > 0
            ? `${Math.round(record.avgJumpsPerMinute)} pulos/min`
            : 'Sem pulos'}
        </span>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        <div>
          <p className="stat-label mb-1">Pulos</p>
          <p className="stat-value">{record.jumps}</p>
        </div>
        <div>
          <p className="stat-label mb-1">Ativo</p>
          <p className="stat-value">{formatClock(record.activeMs)}</p>
        </div>
        <div>
          <p className="stat-label mb-1">Kcal</p>
          <p className="stat-value">{Math.round(record.calories)}</p>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3">
        <span className="text-[11px] text-mist/75">
          Total {formatClock(record.totalMs)} · {record.restPeriodCount} descanso
          {record.restPeriodCount === 1 ? '' : 's'}
        </span>
        <Link
          to={`/result/${record.id}`}
          className="inline-flex items-center gap-1 text-sm font-semibold text-lime transition hover:text-lime-soft"
        >
          Ver resultado
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
