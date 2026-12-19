import { describe, expect, it } from 'vitest';
import { ArmAnalyzer } from '../arm-analyzer';
import type { JumpCycleEvent } from '../jump-counter';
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
  type JumpOptions,
} from './helpers';

/**
 * Cenários de uso real: ritmos diferentes, movimentos incompletos, pausas,
 * movimentos aleatórios, perda temporária do corpo, distância da câmera e
 * aberturas de perna parciais. Usam o mesmo pipeline do app (classificador +
 * analisador de braços) alimentado com frames sintéticos.
 */

const STEP = 20;
type BodyTransform = (body: BodyFeatures) => BodyFeatures;

function rig(mode: ExerciseMode) {
  const classifier = new MovementClassifier(mode, BASELINE);
  const analyzer = new ArmAnalyzer();
  const results: ClassificationResult[] = [];
  let t = 0;

  const frame = (
    now: number,
    motion: ArmMotion,
    body: BodyFeatures | null,
  ): ClassificationResult => {
    const pose = body && motion !== 'none' ? makePoseWithWrists(now, motion) : null;
    const arm = analyzer.add(pose, pose ? 0.8 : 0, now, body?.bodyScale ?? 0);
    const result = classifier.process({ body, arm, now });
    results.push(result);
    return result;
  };

  /** Fica parado (corpo no chão) por `ms`, opcionalmente transformando o frame. */
  const idle = (ms: number, motion: ArmMotion, transform?: BodyTransform) => {
    const end = t + ms;
    while (t < end) {
      const body = makeBody(t);
      frame(t, motion, transform ? transform(body) : body);
      t += STEP;
    }
  };

  /** Um salto completo (impulsão, ar, pouso, confirmação). */
  const jump = (
    motion: ArmMotion,
    options: JumpOptions = {},
    transform?: BodyTransform,
  ) => {
    const target = {
      process: (body: BodyFeatures, now: number): JumpCycleEvent => {
        frame(now, motion, transform ? transform(body) : body);
        return {
          type: 'none',
          phase: 'STANDING',
          candidate: null,
          reason: null,
          baselineReady: true,
        };
      },
    };
    const run = performJump(target, t, STEP, {
      openLegs: options.openLegs ?? mode !== 'jump-rope',
      ...options,
    });
    t = run.endAt;
  };

  /** Perde o corpo (sem frames úteis) por `ms`. */
  const lose = (ms: number, motion: ArmMotion) => {
    const end = t + ms;
    while (t < end) {
      frame(t, motion, null);
      t += STEP;
    }
  };

  const confirmed = () => results.filter((r) => r.confirmedJump).length;

  return { classifier, results, idle, jump, lose, confirmed };
}

describe('Pula Corda — ritmos e intervalos', () => {
  it('conta saltos rápidos seguidos sem pausa, um por salto', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    for (let i = 0; i < 5; i += 1) r.jump('circle');
    expect(r.confirmed()).toBe(5);
    expect(r.classifier.getConfirmedCount()).toBe(5);
  });

  it('conta saltos lentos espaçados por descanso', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    for (let i = 0; i < 4; i += 1) {
      r.jump('circle');
      r.idle(1200, 'circle');
    }
    expect(r.confirmed()).toBe(4);
  });

  it('retoma a contagem depois de uma pausa longa, sem contar a pausa', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    r.jump('circle');
    r.jump('circle');
    expect(r.confirmed()).toBe(2);

    r.idle(4000, 'circle');
    expect(r.confirmed()).toBe(2);

    r.jump('circle');
    expect(r.confirmed()).toBe(3);
  });
});

describe('Pula Corda — movimentos incompletos e ruído', () => {
  it('não conta um salto que nunca pousa (fica no ar tempo demais)', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    // ~1 s no ar: acima do limite máximo de voo, não é um salto completo.
    r.jump('circle', { airFrames: 50 });
    expect(r.confirmed()).toBe(0);
  });

  it('não conta oscilações pequenas do corpo parado (tremor)', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    r.idle(4000, 'circle', (body) => ({
      ...body,
      shoulderY: body.shoulderY + Math.sin(body.timestamp / 90) * 0.005,
    }));
    expect(r.confirmed()).toBe(0);
  });

  it('não conta movimentos aleatórios de braço sem salto', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    r.idle(3000, 'circle');
    r.idle(2000, 'linear');
    expect(r.confirmed()).toBe(0);
  });
});

describe('Pula Corda — perda de detecção e distância da câmera', () => {
  it('retoma a contagem após perda temporária da detecção corporal', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    r.jump('circle');
    expect(r.confirmed()).toBe(1);

    r.lose(1000, 'circle');
    r.idle(400, 'circle');
    r.jump('circle');
    r.jump('circle');
    expect(r.confirmed()).toBe(3);
  });

  it('não conta enquanto o corpo está longe demais e volta a contar ao ajustar', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    const tooFar: BodyTransform = (body) => ({
      ...body,
      framing: 'too-far',
      bodyHeight: 0.2,
    });

    r.jump('circle', {}, tooFar);
    expect(r.confirmed()).toBe(0);
    expect(
      r.results.some((result) => result.recognitionState === 'OUT_OF_FRAME'),
    ).toBe(true);

    r.idle(400, 'circle');
    r.jump('circle');
    expect(r.confirmed()).toBe(1);
  });

  it('não conta enquanto o corpo está perto demais da câmera', () => {
    const r = rig('jump-rope');
    r.idle(600, 'circle');
    const tooClose: BodyTransform = (body) => ({
      ...body,
      framing: 'too-close',
      bodyHeight: 0.95,
    });

    r.jump('circle', {}, tooClose);
    expect(r.confirmed()).toBe(0);
  });
});

describe('Polichinelo — máquina de estados e pernas', () => {
  const makePoliBody = (now: number, overrides: Partial<BodyFeatures> = {}): BodyFeatures =>
    makeBody(now, {
      shoulderWidth: 0.65,
      hipWidth: 0.45,
      ankleSpread: 0.35,
      legSpread: 0.35,
      ...overrides,
    });

  const makePoliArm = (now: number, elevation: number) => ({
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

  const cycle = (classifier: MovementClassifier, startAt: number, step = 90) => {
    let confirmed = 0;
    const frames = [
      { body: makePoliBody(startAt), arm: makePoliArm(startAt, -0.6) },
      {
        body: makePoliBody(startAt + step, {
          shoulderY: 0.28,
          footY: 0.87,
          ankleSpread: 0.55,
          legSpread: 0.55,
        }),
        arm: makePoliArm(startAt + step, -0.2),
      },
      {
        body: makePoliBody(startAt + step * 2, {
          shoulderY: 0.23,
          footY: 0.8,
          ankleSpread: 1.0,
          legSpread: 1.0,
        }),
        arm: makePoliArm(startAt + step * 2, 0.45),
      },
      {
        body: makePoliBody(startAt + step * 3, {
          shoulderY: 0.28,
          footY: 0.87,
          ankleSpread: 0.55,
          legSpread: 0.55,
        }),
        arm: makePoliArm(startAt + step * 3, -0.2),
      },
      {
        body: makePoliBody(startAt + step * 4),
        arm: makePoliArm(startAt + step * 4, -0.6),
      },
    ];
    for (const f of frames) {
      const res = classifier.process({ body: f.body, arm: f.arm, now: f.body.timestamp });
      if (res.confirmedJump) confirmed += 1;
    }
    return { confirmed, endAt: startAt + step * 5 };
  };

  it('conta um ciclo completo Ponto 0 → 1 → 2 → 3 → 4', () => {
    const classifier = new MovementClassifier('shadow-rope', BASELINE);
    const res = cycle(classifier, 0);
    expect(res.confirmed).toBe(1);
    expect(classifier.getConfirmedCount()).toBe(1);
  });

  it('conta 3 repetições consecutivas em alta velocidade (< 500 ms por ciclo)', () => {
    const classifier = new MovementClassifier('shadow-rope', BASELINE);
    let t = 0;
    let total = 0;
    for (let i = 0; i < 3; i += 1) {
      const res = cycle(classifier, t, 80);
      total += res.confirmed;
      t = res.endAt;
    }
    expect(total).toBe(3);
    expect(classifier.getConfirmedCount()).toBe(3);
  });

  it('não conta só abrir e fechar as pernas sem elevar os braços acima dos ombros', () => {
    const r = rig('shadow-rope');
    r.idle(800, 'none');
    r.idle(3000, 'none', (body) => ({
      ...body,
      legSpread: 0.35 + 0.35 * Math.abs(Math.sin(body.timestamp / 200)),
    }));
    expect(r.confirmed()).toBe(0);
  });

  it('não conta o pulo quando as pernas não se movem durante o pulo', () => {
    const r = rig('shadow-rope');
    r.idle(800, 'circle');
    r.jump('circle', { openLegs: false });
    expect(r.confirmed()).toBe(0);
  });

  it('não conta movimento incompleto de polichinelo (pulo que não pousa)', () => {
    const r = rig('shadow-rope');
    r.idle(800, 'circle');
    r.jump('circle', { airFrames: 50 });
    expect(r.confirmed()).toBe(0);
  });

  it('não conta Pular Corda (pernas fechadas e braços abaixados) como Polichinelo', () => {
    const classifier = new MovementClassifier('shadow-rope', BASELINE);
    let t = 0;
    let confirmed = 0;
    for (let i = 0; i < 4; i += 1) {
      for (const dy of [0, -0.05, -0.08, 0]) {
        const res = classifier.process({
          body: makePoliBody(t, { shoulderY: 0.3 + dy, footY: 0.9 + dy }),
          arm: makePoliArm(t, -0.55),
          now: t,
        });
        if (res.confirmedJump) confirmed += 1;
        t += 60;
      }
    }
    expect(confirmed).toBe(0);
    expect(classifier.getConfirmedCount()).toBe(0);
  });
});
