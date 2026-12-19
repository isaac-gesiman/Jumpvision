import { describe, expect, it } from 'vitest';
import { ArmAnalyzer } from '../arm-analyzer';
import { WorkoutSession } from '../workout-session';
import { APP_VERSION } from '../../constants/app';
import type {
  BodyFeatures,
  CalibrationBaseline,
  ClassificationResult,
  ExerciseMode,
} from '../../types';
import {
  BASELINE,
  makeBody,
  makePoseWithWrists,
  performJump,
  performShortHop,
  type ArmMotion,
  type JumpProcess,
} from './helpers';

const START_EPOCH = Date.parse('2026-12-16T12:00:00.000Z');
const STEP_MS = 20;

function createHarness(
  options: {
    mode?: ExerciseMode;
    weightKg?: number | null;
    startAt?: number;
    baseline?: CalibrationBaseline | null;
    calibrationQuality?: number | null;
  } = {},
) {
  const startAt = options.startAt ?? 1000;
  const session = new WorkoutSession({
    mode: options.mode ?? 'jump-rope',
    weightKg: options.weightKg === undefined ? 70 : options.weightKg,
    baseline: options.baseline === undefined ? BASELINE : options.baseline,
    calibrationQuality:
      options.calibrationQuality === undefined ? 0.9 : options.calibrationQuality,
    now: startAt,
    startedAtEpoch: START_EPOCH,
  });
  const analyzer = new ArmAnalyzer();

  const feedAt = (
    now: number,
    body: BodyFeatures | null,
    motion: ArmMotion = 'circle',
  ): ClassificationResult => {
    const pose =
      body && motion !== 'none' ? makePoseWithWrists(now, motion) : null;
    const arm = analyzer.add(pose, pose ? 0.8 : 0, now, body?.bodyScale ?? 0);
    return session.processVision({ body, arm, now });
  };

  const feedFor = (
    start: number,
    durationMs: number,
    factory: (now: number) => BodyFeatures | null = (now) => makeBody(now),
    motion: ArmMotion = 'circle',
  ): ClassificationResult[] => {
    const results: ClassificationResult[] = [];
    for (let now = start; now < start + durationMs; now += STEP_MS) {
      results.push(feedAt(now, factory(now), motion));
    }
    return results;
  };

  const jumpAt = (
    start: number,
    motion: ArmMotion = 'circle',
    openLegs = options.mode === 'shadow-rope',
    closeLegsInAir = false,
  ) => {
    const before = session.getSnapshot().jumps;
    const adapter: JumpProcess = {
      process: (body, now) => {
        feedAt(now, body, motion);
        return {
          type: 'none',
          phase: 'STANDING',
          candidate: null,
          reason: null,
          baselineReady: true,
        };
      },
    };
    const run = performJump(adapter, start, STEP_MS, {
      openLegs,
      closeLegsInAir,
    });
    return {
      endAt: run.endAt,
      confirmed: session.getSnapshot().jumps - before,
      snapshot: session.getSnapshot(),
    };
  };

  return { session, analyzer, feedAt, feedFor, jumpAt };
}

describe('WorkoutSession — cronômetros e estados', () => {
  it('não inicia o tempo ativo antes do primeiro salto confirmado', () => {
    const { session, feedFor, jumpAt } = createHarness({ startAt: 1000 });

    // 2,5 s em READY sem saltos.
    let snapshot = session.tick(3500);
    expect(snapshot.state).toBe('READY');
    expect(snapshot.totalMs).toBe(2500);
    expect(snapshot.activeMs).toBe(0);
    expect(snapshot.calories).toBe(0);
    expect(snapshot.jumps).toBe(0);

    // Ficar em pé (pose válida) não inicia o tempo ativo.
    feedFor(3500, 400);
    snapshot = session.getSnapshot();
    expect(snapshot.state).toBe('READY');
    expect(snapshot.activeMs).toBe(0);
    // O último frame processado foi em 3880 ms (início 1000 ms + 2880 ms).
    expect(snapshot.totalMs).toBe(2880);

    // Primeiro salto confirmado inicia o estado ACTIVE.
    const jump = jumpAt(3900);
    expect(jump.confirmed).toBe(1);
    expect(jump.snapshot.state).toBe('ACTIVE');
    expect(jump.snapshot.jumps).toBe(1);
    expect(jump.snapshot.currentStreak).toBe(1);
    expect(jump.snapshot.longestStreak).toBe(1);

    const confirmedAt = session.classifier.getLastConfirmedAt();
    expect(confirmedAt).toBeGreaterThan(3900);

    // Após 1,5 s sem novos saltos, entra em RESTING.
    let s = session.tick(confirmedAt + 300);
    expect(s.state).toBe('ACTIVE');
    for (let now = confirmedAt + 400; now <= confirmedAt + 2600; now += 100) {
      s = session.tick(now);
    }

    expect(s.state).toBe('RESTING');
    expect(s.restPeriodCount).toBe(1);
    expect(s.currentStreak).toBe(0);
    expect(s.longestStreak).toBe(1);
    // Tempo ativo cobre apenas a janela de graça após o salto (≈1,5 s).
    expect(s.activeMs).toBeGreaterThan(1400);
    expect(s.activeMs).toBeLessThan(1750);
    expect(s.totalMs).toBe(confirmedAt + 2600 - 1000);
    expect(s.calories).toBeGreaterThan(0);

    // Descanso: o tempo total continua, mas ativo e calorias ficam congelados.
    const activeAtRest = s.activeMs;
    const caloriesAtRest = s.calories;
    const totalAtRest = s.totalMs;
    for (let now = confirmedAt + 2700; now <= confirmedAt + 4600; now += 100) {
      s = session.tick(now);
    }
    expect(s.state).toBe('RESTING');
    expect(s.totalMs).toBeCloseTo(totalAtRest + 2000, 0);
    expect(s.activeMs).toBeCloseTo(activeAtRest, 0);
    expect(s.calories).toBeCloseTo(caloriesAtRest, 8);
    expect(s.restMs).toBeGreaterThanOrEqual(1900);
  });

  it('volta a ACTIVE quando um novo salto é confirmado durante o descanso', () => {
    const { session, feedFor, jumpAt } = createHarness({ startAt: 1000 });
    feedFor(1000, 400);
    const first = jumpAt(1400);
    expect(first.confirmed).toBe(1);
    const firstAt = session.classifier.getLastConfirmedAt();

    // Descansa por mais de 2 s.
    let s = session.tick(firstAt + 3200);
    expect(s.state).toBe('RESTING');
    const activeInRest = s.activeMs;

    // Novo salto: a janela de braços ainda precisa estar ativa.
    feedFor(firstAt + 3300, 600);
    const second = jumpAt(firstAt + 4000);
    expect(second.confirmed).toBe(1);
    expect(second.snapshot.state).toBe('ACTIVE');
    expect(second.snapshot.jumps).toBe(2);
    expect(second.snapshot.restPeriodCount).toBe(1);
    // O descanso encerra a sequência anterior; a nova sequência recomeça em 1.
    expect(second.snapshot.currentStreak).toBe(1);
    expect(second.snapshot.longestStreak).toBe(1);

    s = session.tick(session.classifier.getLastConfirmedAt() + 500);
    expect(s.activeMs).toBeGreaterThan(activeInRest + 300);
  });

  it('pausa manual congela tempo ativo e calorias, mas não o tempo total', () => {
    const { session, feedFor, jumpAt } = createHarness({ startAt: 1000 });
    feedFor(1000, 500);
    const first = jumpAt(1500);
    expect(first.confirmed).toBe(1);
    const confirmedAt = session.classifier.getLastConfirmedAt();

    const beforePause = session.tick(confirmedAt + 600);
    expect(beforePause.state).toBe('ACTIVE');
    expect(beforePause.activeMs).toBeGreaterThan(300);

    const pauseAt = confirmedAt + 700;
    session.manualPause(pauseAt);
    let s = session.getSnapshot();
    expect(s.state).toBe('MANUAL_PAUSE');
    expect(s.pauseCount).toBe(1);
    const activeAtPause = s.activeMs;
    const caloriesAtPause = s.calories;
    const totalAtPause = s.totalMs;

    // 3 s pausado: total avança, ativo e calorias não.
    s = session.tick(pauseAt + 3000);
    expect(s.state).toBe('MANUAL_PAUSE');
    expect(s.pauseMs).toBeGreaterThanOrEqual(2900);
    expect(s.totalMs).toBeCloseTo(totalAtPause + 3000, 0);
    expect(s.activeMs).toBeCloseTo(activeAtPause, 0);
    expect(s.calories).toBeCloseTo(caloriesAtPause, 8);

    // Movimento durante a pausa não conta saltos.
    const pausedJump = jumpAt(pauseAt + 3100);
    expect(pausedJump.confirmed).toBe(0);
    expect(session.getSnapshot().jumps).toBe(1);

    // Retomar volta para READY (o próximo salto reativa o treino).
    session.manualResume(pauseAt + 4000);
    s = session.getSnapshot();
    expect(s.state).toBe('READY');
    expect(s.jumps).toBe(1);

    feedFor(pauseAt + 4100, 400);
    const second = jumpAt(pauseAt + 4600);
    expect(second.confirmed).toBe(1);
    expect(second.snapshot.state).toBe('ACTIVE');
    expect(second.snapshot.pauseCount).toBe(1);

    s = session.tick(session.classifier.getLastConfirmedAt() + 400);
    expect(s.activeMs).toBeGreaterThan(activeAtPause);
    expect(s.calories).toBeGreaterThan(caloriesAtPause);
    expect(s.totalMs).toBeGreaterThan(totalAtPause + 5000);
  });

  it('trata perda de rastreamento sem contar tempo ativo nem saltos', () => {
    const { session, feedFor, jumpAt } = createHarness({ startAt: 0 });
    feedFor(0, 400);
    const first = jumpAt(400);
    expect(first.confirmed).toBe(1);
    const confirmedAt = session.classifier.getLastConfirmedAt();

    // Corpo some do quadro por 900 ms.
    const lostStart = confirmedAt + 300;
    feedFor(lostStart, 900, () => null, 'none');
    let s = session.getSnapshot();
    expect(s.state).toBe('TRACKING_LOST');
    expect(s.trackingQuality).toBe('lost');
    expect(s.message).toBe('Rastreamento perdido');

    const activeAtLoss = s.activeMs;
    s = session.tick(lostStart + 1500);
    expect(s.state).toBe('TRACKING_LOST');
    expect(s.totalMs).toBe(lostStart + 1500);
    // O tempo ativo não cresce enquanto o rastreamento está perdido.
    expect(s.activeMs).toBeCloseTo(activeAtLoss, 0);

    // Retorno estável por mais de 450 ms recupera para READY.
    let recovered = false;
    for (let now = lostStart + 1600; now < lostStart + 2800; now += STEP_MS) {
      feedFor(now, STEP_MS);
      if (session.getState() === 'READY') {
        recovered = true;
        break;
      }
    }
    expect(recovered).toBe(true);
    expect(session.getSnapshot().jumps).toBe(1);
    expect(session.getSnapshot().state).toBe('READY');

    // Um novo salto volta a contar.
    const next = jumpAt(lostStart + 3000);
    expect(next.confirmed).toBe(1);
    expect(next.snapshot.jumps).toBe(2);
    expect(next.snapshot.state).toBe('ACTIVE');
  });
});

describe('WorkoutSession — contagem e registro final', () => {
  it('ignora saltos curtos demais (ruído)', () => {
    const { session, feedAt } = createHarness({ startAt: 0 });
    for (let now = 0; now < 400; now += STEP_MS) {
      feedAt(now, makeBody(now));
    }

    const adapter: JumpProcess = {
      process: (body, now) => {
        feedAt(now, body, 'circle');
        return {
          type: 'none',
          phase: 'STANDING',
          candidate: null,
          reason: null,
          baselineReady: true,
        };
      },
    };
    performShortHop(adapter, 400, STEP_MS);

    const s = session.tick(1600);
    expect(s.jumps).toBe(0);
    expect(s.state).toBe('READY');
    expect(s.activeMs).toBe(0);
    expect(s.calories).toBe(0);
    expect(s.totalMs).toBe(1600);
  });

  it('exige braços acima dos ombros no modo Polichinelo', () => {
    const { session, feedFor, jumpAt } = createHarness({
      startAt: 0,
      mode: 'shadow-rope',
    });
    feedFor(0, 900, undefined, 'open');
    const withLowArms = jumpAt(900, 'open');
    expect(withLowArms.confirmed).toBe(0);
    expect(session.getState()).toBe('READY');
    expect(session.getSnapshot().activeMs).toBe(0);

    // Ciclo completo de Polichinelo (Ponto 0 -> 2 -> 4): confirma +1.
    let t = withLowArms.endAt;
    const arm = (at: number, elevation: number) => ({
      timestamp: at,
      activity: elevation > -0.2 ? 0.6 : 0.1,
      circularity: 0.2,
      opening: elevation > -0.2 ? 0.7 : 0.1,
      symmetry: 0.9,
      handPresence: 0.8,
      score: elevation > -0.2 ? 0.65 : 0.1,
      peakScore: 0.65,
      leftAmplitude: 0.5,
      rightAmplitude: 0.5,
      directionConsistency: 0.6,
      windowMs: 300,
      elevation,
      peakElevation: Math.max(elevation, -0.5),
      wristSpread: elevation > -0.2 ? 1.2 : 0.5,
      armsOverhead: elevation >= -0.05,
      armsDown: elevation <= -0.35,
    });
    const frames = [
      { at: t, spread: 0.35, shoulderY: 0.3, footY: 0.9, elevation: -0.6 },
      { at: t + 80, spread: 0.55, shoulderY: 0.28, footY: 0.87, elevation: -0.2 },
      { at: t + 180, spread: 1.0, shoulderY: 0.23, footY: 0.8, elevation: 0.45 },
      { at: t + 280, spread: 0.55, shoulderY: 0.28, footY: 0.87, elevation: -0.2 },
      { at: t + 380, spread: 0.35, shoulderY: 0.3, footY: 0.9, elevation: -0.6 },
    ];
    for (const f of frames) {
      session.processVision({
        now: f.at,
        body: makeBody(f.at, {
          shoulderWidth: 0.65,
          hipWidth: 0.45,
          ankleSpread: f.spread,
          legSpread: f.spread,
          shoulderY: f.shoulderY,
          footY: f.footY,
        }),
        arm: arm(f.at, f.elevation),
      });
    }
    session.tick(t + 680);
    expect(session.getState()).toBe('ACTIVE');
    expect(session.getSnapshot().jumps).toBe(1);
    expect(session.getSnapshot().calories).toBeGreaterThan(0);
  });

  it('exige abrir/fechar as pernas no modo Polichinelo', () => {
    const { session, feedFor, jumpAt } = createHarness({
      startAt: 0,
      mode: 'shadow-rope',
    });
    feedFor(0, 900, undefined, 'circle');

    // Braços girando, mas pernas paradas: não confirma.
    const closedLegs = jumpAt(900, 'circle', false);
    expect(closedLegs.confirmed).toBe(0);
    expect(session.getState()).toBe('READY');

    // Agora executa ciclo completo Ponto 0 -> 2 -> 4: confirma.
    const t = closedLegs.endAt;
    const arm = (at: number, elevation: number) => ({
      timestamp: at,
      activity: elevation > -0.2 ? 0.6 : 0.1,
      circularity: 0.2,
      opening: elevation > -0.2 ? 0.7 : 0.1,
      symmetry: 0.9,
      handPresence: 0.8,
      score: elevation > -0.2 ? 0.65 : 0.1,
      peakScore: 0.65,
      leftAmplitude: 0.5,
      rightAmplitude: 0.5,
      directionConsistency: 0.6,
      windowMs: 300,
      elevation,
      peakElevation: Math.max(elevation, -0.5),
      wristSpread: elevation > -0.2 ? 1.2 : 0.5,
      armsOverhead: elevation >= -0.05,
      armsDown: elevation <= -0.35,
    });
    for (const f of [
      { at: t, spread: 0.35, shoulderY: 0.3, footY: 0.9, elevation: -0.6 },
      { at: t + 100, spread: 1.0, shoulderY: 0.23, footY: 0.8, elevation: 0.45 },
      { at: t + 240, spread: 0.35, shoulderY: 0.3, footY: 0.9, elevation: -0.6 },
    ]) {
      session.processVision({
        now: f.at,
        body: makeBody(f.at, {
          shoulderWidth: 0.65,
          hipWidth: 0.45,
          ankleSpread: f.spread,
          legSpread: f.spread,
          shoulderY: f.shoulderY,
          footY: f.footY,
        }),
        arm: arm(f.at, f.elevation),
      });
    }
    expect(session.getState()).toBe('ACTIVE');
    expect(session.getSnapshot().jumps).toBe(1);
  });

  it('conta um polichinelo por ciclo completo (Ponto 0 → 2 → 4)', () => {
    const { session } = createHarness({
      startAt: 0,
      mode: 'shadow-rope',
    });
    const arm = (at: number, elevation: number) => ({
      timestamp: at,
      activity: elevation > -0.2 ? 0.6 : 0.1,
      circularity: 0.2,
      opening: elevation > -0.2 ? 0.7 : 0.1,
      symmetry: 0.9,
      handPresence: 0.8,
      score: elevation > -0.2 ? 0.65 : 0.1,
      peakScore: 0.65,
      leftAmplitude: 0.5,
      rightAmplitude: 0.5,
      directionConsistency: 0.6,
      windowMs: 300,
      elevation,
      peakElevation: Math.max(elevation, -0.5),
      wristSpread: elevation > -0.2 ? 1.2 : 0.5,
      armsOverhead: elevation >= -0.05,
      armsDown: elevation <= -0.35,
    });
    const runCycle = (startAt: number) => {
      for (const f of [
        { at: startAt, spread: 0.35, shoulderY: 0.3, footY: 0.9, elevation: -0.6 },
        { at: startAt + 120, spread: 1.0, shoulderY: 0.23, footY: 0.8, elevation: 0.45 },
        { at: startAt + 280, spread: 0.35, shoulderY: 0.3, footY: 0.9, elevation: -0.6 },
      ]) {
        session.processVision({
          now: f.at,
          body: makeBody(f.at, {
            shoulderWidth: 0.65,
            hipWidth: 0.45,
            ankleSpread: f.spread,
            legSpread: f.spread,
            shoulderY: f.shoulderY,
            footY: f.footY,
          }),
          arm: arm(f.at, f.elevation),
        });
      }
      return startAt + 340;
    };

    const next = runCycle(0);
    expect(session.getSnapshot().jumps).toBe(1);
    expect(session.getSnapshot().recognitionState).not.toBe('POSSIBLE_ERROR');

    runCycle(next);
    expect(session.getSnapshot().jumps).toBe(2);
    expect(session.getState()).toBe('ACTIVE');
  });

  it('gera registro final consistente e idempotente', () => {
    const { session, feedFor, jumpAt } = createHarness({ startAt: 0 });
    session.tick(2000);
    feedFor(2000, 400);
    const first = jumpAt(2400);
    expect(first.confirmed).toBe(1);
    const firstAt = session.classifier.getLastConfirmedAt();
    session.tick(firstAt + 700);
    feedFor(firstAt + 800, 300);
    const second = jumpAt(firstAt + 1200);
    expect(second.confirmed).toBe(1);
    expect(session.getSnapshot().jumps).toBe(2);

    const secondAt = session.classifier.getLastConfirmedAt();
    session.tick(secondAt + 500);
    const finishAt = secondAt + 800;
    const record = session.finish(finishAt);

    expect(record.schemaVersion).toBe(1);
    expect(record.id).toBe(session.id);
    expect(record.id.startsWith('workout_')).toBe(true);
    expect(record.mode).toBe('jump-rope');
    expect(record.startedAt).toBe(new Date(START_EPOCH).toISOString());
    expect(record.endedAt).toBe(new Date(START_EPOCH + record.totalMs).toISOString());
    expect(record.jumps).toBe(2);
    expect(record.totalMs).toBe(finishAt);
    expect(record.activeMs).toBeGreaterThan(800);
    expect(record.activeMs).toBeLessThan(record.totalMs);
    expect(record.pauseCount).toBe(0);
    expect(record.restPeriodCount).toBe(0);
    expect(record.longestStreak).toBe(2);
    expect(record.avgJumpsPerMinute).toBeCloseTo(
      record.jumps / (record.activeMs / 60000),
      6,
    );
    expect(record.calories).toBeGreaterThan(0);
    expect(record.metEstimate).toBeGreaterThanOrEqual(8.8);
    expect(record.metEstimate).toBeLessThanOrEqual(12.3);
    expect(record.trackingQuality).toBeGreaterThan(0.5);
    expect(record.calibrationQuality).toBe(0.9);
    expect(record.appVersion).toBe(APP_VERSION);
    expect(session.getState()).toBe('FINISHED');

    // Chamadas posteriores não alteram o registro nem os cronômetros.
    const after = session.tick(finishAt + 5000);
    expect(after.totalMs).toBe(record.totalMs);
    expect(after.state).toBe('FINISHED');
    const again = session.finish(finishAt + 9000);
    expect(again).toBe(record);
    expect(again.totalMs).toBe(record.totalMs);
  });

  it('não inventa calorias quando o peso não foi informado', () => {
    const { session, feedFor, jumpAt } = createHarness({
      startAt: 0,
      weightKg: null,
    });
    feedFor(0, 400);
    const jump = jumpAt(400);
    expect(jump.confirmed).toBe(1);
    const at = session.classifier.getLastConfirmedAt();
    const s = session.tick(at + 800);
    expect(s.activeMs).toBeGreaterThan(500);
    expect(s.calories).toBe(0);
    expect(s.weightKg).toBe(0);
    const record = session.finish(at + 900);
    expect(record.calories).toBe(0);
    expect(record.activeMs).toBeGreaterThan(0);
    expect(record.metEstimate).toBeGreaterThanOrEqual(8.8);
    expect(record.metEstimate).toBeLessThanOrEqual(12.3);
  });

  it('recalibrar (troca de câmera) preserva saltos, tempos e calorias', () => {
    const { session, feedFor, jumpAt } = createHarness({ startAt: 0 });
    feedFor(0, 400);
    const jump = jumpAt(400);
    expect(jump.confirmed).toBe(1);
    const at = session.classifier.getLastConfirmedAt();
    // O tempo ativo conta até o instante exato da recalibração.
    const before = session.tick(at + 1000);
    const jumpsBefore = before.jumps;
    const activeBefore = before.activeMs;
    const calBefore = before.calories;

    session.recalibrate(at + 1000);
    const after = session.getSnapshot();
    expect(after.state).toBe('READY');
    expect(after.jumps).toBe(jumpsBefore);
    expect(after.activeMs).toBeCloseTo(activeBefore, 0);
    expect(after.calories).toBeCloseTo(calBefore, 8);
    expect(after.baselineReady).toBe(false);
    expect(session.classifier.getDetector().hasBaseline()).toBe(false);
  });

  it('marca erro de câmera sem perder o progresso e recupera para READY', () => {
    const { session, feedFor, jumpAt } = createHarness({ startAt: 0 });
    feedFor(0, 400);
    jumpAt(400);
    const at = session.classifier.getLastConfirmedAt();
    const before = session.tick(at + 600);
    session.markError(at + 600);
    let s = session.getSnapshot();
    expect(s.state).toBe('ERROR');
    expect(s.message).toBe('Câmera indisponível');
    expect(s.jumps).toBe(1);
    expect(s.activeMs).toBeCloseTo(before.activeMs, 0);

    // Total continua avançando em ERROR; ativo não.
    const totalAtError = s.totalMs;
    const activeAtError = s.activeMs;
    s = session.tick(at + 3000);
    expect(s.state).toBe('ERROR');
    expect(s.totalMs).toBe(at + 3000);
    expect(s.activeMs).toBeCloseTo(activeAtError, 0);

    session.recoverFromError(at + 3100);
    expect(session.getState()).toBe('READY');
    expect(session.getSnapshot().jumps).toBe(1);
  });

  it('inicia sem calibração prévia, calibra automaticamente e conta os saltos', () => {
    // Fluxo "Pular calibração e começar agora": baseline e qualidade nulas.
    const { session, feedFor, jumpAt } = createHarness({
      startAt: 0,
      baseline: null,
      calibrationQuality: null,
    });

    // Parado por um instante: o detector captura a linha de base sozinho.
    const warmup = feedFor(0, 700);
    expect(warmup[0].baselineReady).toBe(false);
    expect(warmup[0].message).toBe('Fique em pé por um instante para calibrar');
    expect(warmup[warmup.length - 1].baselineReady).toBe(true);
    expect(session.getSnapshot().baselineReady).toBe(true);

    const jump = jumpAt(700);
    expect(jump.confirmed).toBe(1);
    expect(jump.snapshot.jumps).toBe(1);

    const record = session.finish(jump.endAt + 300);
    expect(record.jumps).toBe(1);
    // A qualidade registrada vem da linha de base automática, não de zero.
    expect(record.calibrationQuality).toBeGreaterThan(0.5);
  });
});
