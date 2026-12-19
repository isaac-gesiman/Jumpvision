import { describe, expect, it } from 'vitest';
import { ArmAnalyzer } from '../arm-analyzer';
import type { JumpCycleEvent } from '../jump-counter';
import type { JumpDetectorConfig } from '../jump-counter';
import { MovementClassifier } from '../movement-classifier';
import type {
  BodyFeatures,
  ClassificationResult,
  ExerciseMode,
} from '../../types';
import {
  BASELINE,
  makeBody,
  makePoseWithWrists,
  performJump,
  type ArmMotion,
} from './helpers';

const STEP_MS = 20;

function createRunner(
  mode: ExerciseMode,
  baseline = BASELINE,
  config: Partial<JumpDetectorConfig> = {},
) {
  const classifier = new MovementClassifier(mode, baseline, config);
  const analyzer = new ArmAnalyzer();
  let t = 0;

  const processFrame = (
    now: number,
    motion: ArmMotion,
    body: BodyFeatures | null,
  ): ClassificationResult => {
    const pose = body && motion !== 'none' ? makePoseWithWrists(now, motion) : null;
    const arm = analyzer.add(
      pose,
      pose ? 0.8 : 0,
      now,
      body?.bodyScale ?? 0,
    );
    return classifier.process({ body, arm, now });
  };

  const warmup = (durationMs: number, motion: ArmMotion): ClassificationResult[] => {
    const results: ClassificationResult[] = [];
    const end = t + durationMs;
    while (t < end) {
      results.push(processFrame(t, motion, makeBody(t)));
      t += STEP_MS;
    }
    return results;
  };

  const jump = (
    motion: ArmMotion,
    options: { openLegs?: boolean; closeLegsInAir?: boolean } = {},
  ): ClassificationResult[] => {
    const results: ClassificationResult[] = [];
    const adapter = {
      process: (body: BodyFeatures, now: number): JumpCycleEvent => {
        results.push(processFrame(now, motion, body));
        return {
          type: 'none',
          phase: 'STANDING',
          candidate: null,
          reason: null,
          baselineReady: true,
        };
      },
    };
    const run = performJump(adapter, t, STEP_MS, {
      openLegs: options.openLegs ?? mode !== 'jump-rope',
      closeLegsInAir: options.closeLegsInAir,
    });
    t = run.endAt;
    return results;
  };

  return {
    classifier,
    analyzer,
    warmup,
    jump,
    processFrame,
    getNow: () => t,
  };
}

describe('MovementClassifier — Pula Corda', () => {
  it('confirma um salto completo com braços em movimento circular', () => {
    const runner = createRunner('jump-rope');
    const warm = runner.warmup(600, 'circle');
    expect(warm.every((result) => result.trackingReliable)).toBe(true);

    const results = runner.jump('circle');
    const confirmed = results.filter((result) => result.confirmedJump);

    expect(confirmed).toHaveLength(1);
    const jump = confirmed[0].confirmedJump!;
    expect(confirmed[0].recognitionState).toBe('JUMPING');
    expect(confirmed[0].trackingReliable).toBe(true);
    expect(jump.quality).toBeGreaterThan(0.5);
    expect(jump.peakCoreLift).toBeCloseTo(0.4, 2);
    expect(jump.peakHipLift).toBeCloseTo(0.4, 2);
    expect(jump.syncScore).toBeGreaterThan(0);
    expect(jump.syncScore).toBeLessThanOrEqual(1);
    expect(runner.classifier.getConfirmedCount()).toBe(1);
    expect(runner.classifier.getLastConfirmedAt()).toBe(jump.at);
  });

  it('continua contando mesmo sem as mãos visíveis (evidência de braços é complementar)', () => {
    const runner = createRunner('jump-rope');
    runner.warmup(400, 'none');
    const results = runner.jump('none');
    const confirmed = results.filter((result) => result.confirmedJump);

    expect(confirmed).toHaveLength(1);
    // Sem braços, o armScore é baixo, mas o salto continua válido.
    expect(confirmed[0].confirmedJump!.armScore).toBeLessThan(0.3);
    expect(confirmed[0].confirmedJump!.syncScore).toBeGreaterThan(0);
  });

  it('classifica o salto como duplicado quando ocorre rápido demais', () => {
    const runner = createRunner('jump-rope', BASELINE, {
      hardMinIntervalMs: 500,
      adaptiveMinCeilingMs: 500,
    });
    runner.warmup(600, 'circle');

    const first = runner.jump('circle');
    expect(first.filter((result) => result.confirmedJump)).toHaveLength(1);

    const second = runner.jump('circle');
    expect(second.filter((result) => result.confirmedJump)).toHaveLength(0);
    expect(second.some((result) => result.rejectedJump === 'duplicate')).toBe(true);
    expect(runner.classifier.getConfirmedCount()).toBe(1);
  });

  it('ignora um salto curto demais', () => {
    const runner = createRunner('jump-rope');
    runner.warmup(600, 'circle');
    const results = runner.jump('circle');
    const confirmed = results.filter((result) => result.confirmedJump);
    expect(confirmed).toHaveLength(1);

    // Um segundo ciclo curto (180 ms depois) não pode gerar salto.
    const adapter = {
      process: (body: BodyFeatures, now: number) => {
        runner.processFrame(now, 'circle', body);
        return {
          type: 'none' as const,
          phase: 'STANDING' as const,
          candidate: null,
          reason: null,
          baselineReady: true,
        };
      },
    };
    // Override: alimenta apenas um frame no ar e volta ao chão.
    const start = runner.getNow();
    let now = start;
    for (const overrides of [
      { shoulderY: 0.285, hipY: 0.48, footY: 0.875, leftFootY: 0.875, rightFootY: 0.875 },
      { shoulderY: 0.27, hipY: 0.47, footY: 0.87, leftFootY: 0.87, rightFootY: 0.87 },
      { shoulderY: 0.25, hipY: 0.43, footY: 0.82, leftFootY: 0.82, rightFootY: 0.82 },
      { shoulderY: 0.3, hipY: 0.5, footY: 0.9 },
      { shoulderY: 0.3, hipY: 0.5, footY: 0.9 },
      { shoulderY: 0.3, hipY: 0.5, footY: 0.9 },
    ]) {
      runner.processFrame(now, 'circle', makeBody(now, overrides));
      now += STEP_MS;
    }
    expect(runner.classifier.getConfirmedCount()).toBe(1);
    void adapter;
  });
});

describe('MovementClassifier — Polichinelo', () => {
  const makePolichineloBody = (
    now: number,
    overrides: Partial<BodyFeatures> = {},
  ): BodyFeatures =>
    makeBody(now, {
      shoulderWidth: 0.65,
      hipWidth: 0.45,
      ankleSpread: 0.35,
      legSpread: 0.35,
      ...overrides,
    });

  const makePolichineloArm = (now: number, elevation: number) => ({
    timestamp: now,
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

  const runPolichineloCycle = (
    classifier: MovementClassifier,
    startAt: number,
    options: { openSpread?: number; peakElevation?: number; stepMs?: number } = {},
  ) => {
    const step = options.stepMs ?? 90;
    const spread = options.openSpread ?? 1.0;
    const elevation = options.peakElevation ?? 0.45;
    const results: ClassificationResult[] = [];
    const sequence = [
      { body: makePolichineloBody(startAt), arm: makePolichineloArm(startAt, -0.6) },
      {
        body: makePolichineloBody(startAt + step, {
          shoulderY: 0.28,
          footY: 0.87,
          ankleSpread: 0.55,
          legSpread: 0.55,
        }),
        arm: makePolichineloArm(startAt + step, -0.2),
      },
      {
        body: makePolichineloBody(startAt + step * 2, {
          shoulderY: 0.23,
          footY: 0.8,
          ankleSpread: spread,
          legSpread: spread,
        }),
        arm: makePolichineloArm(startAt + step * 2, elevation),
      },
      {
        body: makePolichineloBody(startAt + step * 3, {
          shoulderY: 0.28,
          footY: 0.87,
          ankleSpread: 0.55,
          legSpread: 0.55,
        }),
        arm: makePolichineloArm(startAt + step * 3, -0.2),
      },
      {
        body: makePolichineloBody(startAt + step * 4),
        arm: makePolichineloArm(startAt + step * 4, -0.6),
      },
    ];
    for (const frame of sequence) {
      results.push(
        classifier.process({
          body: frame.body,
          arm: frame.arm,
          now: frame.body.timestamp,
        }),
      );
    }
    return { results, endAt: startAt + step * 5 };
  };

  it('reconhece braço circular rápido em janela curta (~250 ms)', () => {
    const analyzer = new ArmAnalyzer();
    let now = 0;
    let circular = analyzer.getLast();
    for (let i = 0; i < 9; i += 1) {
      circular = analyzer.add(makePoseWithWrists(now, 'circle'), 0, now, 0.2);
      now += 33;
    }
    expect(circular.windowMs).toBeLessThan(600);
    expect(circular.circularity).toBeGreaterThan(0.08);
    expect(circular.score).toBeGreaterThan(0.18);

    const linearAnalyzer = new ArmAnalyzer();
    let linear = linearAnalyzer.getLast();
    now = 0;
    for (let i = 0; i < 9; i += 1) {
      linear = linearAnalyzer.add(
        makePoseWithWrists(now, 'linear'),
        0,
        now,
        0.2,
      );
      now += 33;
    }
    expect(linear.circularity).toBe(0);
  });

  it('confirma +1 Polichinelo ao completar o ciclo Ponto 0 → 1 → 2 → 3 → 4', () => {
    const classifier = new MovementClassifier('shadow-rope', BASELINE);
    const { results } = runPolichineloCycle(classifier, 0);
    const confirmed = results.filter((result) => result.confirmedJump);

    expect(confirmed).toHaveLength(1);
    const jump = confirmed[0].confirmedJump!;
    expect(confirmed[0].recognitionState).toBe('JUMPING');
    expect(jump.syncScore).toBeGreaterThan(0.3);
    expect(jump.syncScore).toBeLessThanOrEqual(1);
    expect(jump.armScore).toBeGreaterThan(0.5);
    expect(classifier.getConfirmedCount()).toBe(1);
    expect(classifier.getPolichineloPhase()).toBe('POINT_0');
  });

  it('não conta saltos quando as pernas abrem mas os braços não ultrapassam os ombros', () => {
    const runner = createRunner('shadow-rope');
    runner.warmup(800, 'open');

    const first = runner.jump('open');
    expect(first.filter((result) => result.confirmedJump)).toHaveLength(0);
    expect(first.some((result) => result.rejectedJump === 'arm-evidence')).toBe(true);
    expect(first.some((result) => result.recognitionState === 'POSSIBLE_ERROR')).toBe(true);
    expect(runner.classifier.getConfirmedCount()).toBe(0);

    const second = runner.jump('open');
    expect(second.filter((result) => result.confirmedJump)).toHaveLength(0);
    expect(
      second.some(
        (result) =>
          result.message === 'Eleve os braços acima dos ombros no polichinelo',
      ),
    ).toBe(true);
  });

  it('não conta saltos quando as pernas ficam fechadas/paradas', () => {
    const runner = createRunner('shadow-rope');
    runner.warmup(800, 'circle');

    const first = runner.jump('circle', { openLegs: false });
    expect(first.filter((result) => result.confirmedJump)).toHaveLength(0);
    expect(first.some((result) => result.rejectedJump === 'leg-evidence')).toBe(true);
    expect(first.some((result) => result.recognitionState === 'POSSIBLE_ERROR')).toBe(true);

    const second = runner.jump('circle', { openLegs: false });
    expect(second.filter((result) => result.confirmedJump)).toHaveLength(0);
    expect(
      second.some(
        (result) => result.message === 'Abra e feche as pernas no ritmo do salto',
      ),
    ).toBe(true);
    expect(runner.classifier.getConfirmedCount()).toBe(0);
  });

  it('conta um único polichinelo por ciclo completo (abertura + fechamento)', () => {
    const classifier = new MovementClassifier('shadow-rope', BASELINE);
    const first = runPolichineloCycle(classifier, 0);
    expect(first.results.filter((r) => r.confirmedJump)).toHaveLength(1);
    // Só conta no fechamento (último frame), não no pico (índice 2).
    expect(first.results[2].confirmedJump).toBeNull();
    expect(first.results[4].confirmedJump).not.toBeNull();

    const second = runPolichineloCycle(classifier, first.endAt);
    expect(second.results.filter((r) => r.confirmedJump)).toHaveLength(1);
    expect(classifier.getConfirmedCount()).toBe(2);
  });

  it('aceita ciclo rápido (< 500 ms) sem cooldown longo', () => {
    const classifier = new MovementClassifier('shadow-rope', BASELINE);
    const first = runPolichineloCycle(classifier, 0, { stepMs: 80 });
    expect(first.results.filter((r) => r.confirmedJump)).toHaveLength(1);

    const second = runPolichineloCycle(classifier, first.endAt, { stepMs: 80 });
    expect(second.results.filter((r) => r.confirmedJump)).toHaveLength(1);
    expect(classifier.getConfirmedCount()).toBe(2);
  });

  it('não conta quando os braços se movem sem salto', () => {
    const runner = createRunner('shadow-rope');
    runner.warmup(1800, 'circle');
    expect(runner.classifier.getConfirmedCount()).toBe(0);

    const results: ClassificationResult[] = [];
    for (let i = 0; i < 30; i += 1) {
      const now = runner.getNow();
      results.push(runner.processFrame(now, 'circle', makeBody(now)));
    }
    expect(runner.classifier.getConfirmedCount()).toBe(0);
    expect(
      results.some(
        (result) =>
          result.recognitionState === 'POSSIBLE_ERROR' &&
          result.message === 'Falta o salto para confirmar',
      ),
    ).toBe(true);
  });

  it('não conta saltos sem nenhum movimento dos braços e sem erro se pernas também fechadas', () => {
    const runner = createRunner('shadow-rope');
    runner.warmup(800, 'none');
    const results = runner.jump('none');
    expect(results.filter((result) => result.confirmedJump)).toHaveLength(0);
    expect(results.some((result) => result.rejectedJump === 'arm-evidence')).toBe(true);
    expect(runner.classifier.getConfirmedCount()).toBe(0);
  });
});

describe('MovementClassifier — enquadramento e rastreamento', () => {
  it('informa quando o corpo está fora do enquadramento', () => {
    const runner = createRunner('jump-rope');
    const result = runner.classifier.process({
      body: null,
      arm: null,
      now: 1000,
    });
    expect(result.recognitionState).toBe('OUT_OF_FRAME');
    expect(result.trackingReliable).toBe(false);
    expect(result.trackingQuality).toBe('lost');
    expect(result.message).toBe('Enquadre o corpo inteiro');
    expect(result.confirmedJump).toBeNull();
  });

  it('não confirma saltos com o corpo parcialmente visível', () => {
    const runner = createRunner('jump-rope');
    runner.warmup(300, 'circle');
    const now = runner.getNow();
    const partial = makeBody(now, {
      fullBodyVisible: false,
      feetVisible: false,
      framing: 'partial',
      confidence: 0.7,
    });
    const result = runner.classifier.process({
      body: partial,
      arm: runner.analyzer.getLast(),
      now,
    });
    expect(result.recognitionState).toBe('OUT_OF_FRAME');
    expect(result.trackingReliable).toBe(false);
    expect(result.trackingQuality).not.toBe('good');
  });

  it('pede para afastar quando o corpo está grande demais no quadro', () => {
    const runner = createRunner('jump-rope');
    const result = runner.classifier.process({
      body: makeBody(50, { framing: 'too-close', fullBodyVisible: false }),
      arm: null,
      now: 50,
    });
    expect(result.recognitionState).toBe('OUT_OF_FRAME');
    expect(result.message).toBe('Afaste-se um pouco da câmera');
  });

  it('calcula cadência e regularidade após três saltos', () => {
    const runner = createRunner('jump-rope');
    runner.warmup(400, 'circle');
    let t = runner.getNow();
    const confirmedAt: number[] = [];

    for (let i = 0; i < 3; i += 1) {
      const before = runner.classifier.getConfirmedCount();
      const results = runner.jump('circle');
      const jump = results.find((result) => result.confirmedJump);
      if (jump?.confirmedJump) {
        confirmedAt.push(jump.confirmedJump.at);
      }
      expect(runner.classifier.getConfirmedCount()).toBe(before + 1);
      // Intervalo regular de ~500 ms entre saltos.
      t = runner.getNow();
      for (let j = 0; j < 10; j += 1) {
        runner.processFrame(t, 'circle', makeBody(t));
        t += STEP_MS;
      }
    }

    expect(confirmedAt).toHaveLength(3);
    expect(runner.classifier.getCadence()).toBeGreaterThan(60);
    expect(runner.classifier.getCadence()).toBeLessThan(180);
    expect(runner.classifier.getRegularity()).toBeGreaterThan(0.5);
    expect(runner.classifier.getRegularity()).toBeLessThanOrEqual(1);
  });

  it('resetBaseline exige nova estabilização e depois volta a contar', () => {
    const runner = createRunner('jump-rope');
    runner.warmup(400, 'circle');
    runner.classifier.resetBaseline();
    runner.classifier.resetCycle();

    // Sem linha de base, o primeiro salto não é confirmado.
    const withoutBaseline = runner.jump('circle');
    expect(withoutBaseline.filter((result) => result.confirmedJump)).toHaveLength(0);

    // Ficando parado, a linha de base é recapturada automaticamente.
    const recalibrated = runner.warmup(700, 'circle');
    expect(recalibrated[recalibrated.length - 1].baselineReady).toBe(true);

    const withBaseline = runner.jump('circle');
    expect(withBaseline.filter((result) => result.confirmedJump)).toHaveLength(1);
  });
});
