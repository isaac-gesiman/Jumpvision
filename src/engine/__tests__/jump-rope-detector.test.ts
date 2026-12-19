import { describe, expect, it } from 'vitest';
import { JumpRopeDetector } from '../jump-rope-detector';
import { MovementClassifier } from '../movement-classifier';
import type { ArmFeatures, BodyFeatures } from '../../types';
import { BASELINE, makeBody } from './helpers';

function makeArm(
  now: number,
  elevation: number,
  overrides: Partial<ArmFeatures> = {},
): ArmFeatures {
  return {
    timestamp: now,
    activity: 0.2,
    circularity: 0.35,
    opening: 0.05,
    symmetry: 0.9,
    handPresence: 0.8,
    score: 0.3,
    peakScore: 0.3,
    leftAmplitude: 0.15,
    rightAmplitude: 0.15,
    directionConsistency: 0.7,
    windowMs: 300,
    elevation,
    peakElevation: elevation,
    wristSpread: 0.45,
    armsOverhead: elevation >= -0.05,
    armsDown: elevation <= -0.35,
    ...overrides,
  };
}

function bodyAt(
  now: number,
  overrides: Partial<BodyFeatures> = {},
): BodyFeatures {
  return makeBody(now, {
    shoulderWidth: 0.65,
    hipWidth: 0.45,
    ankleSpread: 0.35,
    legSpread: 0.35,
    ...overrides,
  });
}

describe('JumpRopeDetector — máquina de estados (Ponto 0 → Ponto 1 → Ponto 2/0)', () => {
  it('conta +1 salto ao completar o ciclo Ponto 0 → Ponto 1 → retorno ao Ponto 0', () => {
    const detector = new JumpRopeDetector(BASELINE);

    const p0 = detector.process(bodyAt(0), makeArm(0, -0.6), 0);
    expect(p0.phase).toBe('POINT_0');
    expect(p0.label).toBe('Ponto 0 - Solo');
    expect(p0.completed).toBeNull();

    const p1 = detector.process(
      bodyAt(80, { shoulderY: 0.26, hipY: 0.46, footY: 0.85 }),
      makeArm(80, -0.55),
      80,
    );
    expect(p1.phase).toBe('POINT_1');
    expect(p1.label).toBe('Ponto 1 - No ar');
    expect(p1.completed).toBeNull();

    const p2 = detector.process(bodyAt(180), makeArm(180, -0.6), 180);
    expect(p2.status).toBe('confirmed');
    expect(p2.completed).not.toBeNull();
    expect(p2.completed!.airTimeMs).toBe(100);
    expect(p2.phase).toBe('POINT_0');
  });

  it('detecta saltos em alta velocidade (2 a 3 saltos por segundo, < 500 ms por ciclo)', () => {
    const detector = new JumpRopeDetector(BASELINE);
    let t = 0;
    let count = 0;

    for (let i = 0; i < 6; i += 1) {
      detector.process(bodyAt(t), makeArm(t, -0.6), t);
      t += 110;
      detector.process(
        bodyAt(t, { shoulderY: 0.265, hipY: 0.465, footY: 0.86 }),
        makeArm(t, -0.55),
        t,
      );
      t += 120;
      const land = detector.process(bodyAt(t), makeArm(t, -0.6), t);
      if (land.completed) count += 1;
      t += 100; // ~330 ms por ciclo (~3 saltos/s)
    }

    expect(count).toBe(6);
  });

  it('rejeita Polichinelo (pernas abertas lateralmente) como movimento inválido para Pular Corda', () => {
    const detector = new JumpRopeDetector(BASELINE);

    detector.process(bodyAt(0), makeArm(0, -0.6), 0);
    const airborne = detector.process(
      bodyAt(90, {
        shoulderY: 0.25,
        hipY: 0.45,
        footY: 0.84,
        ankleSpread: 1.05,
        legSpread: 1.05,
      }),
      makeArm(90, -0.55),
      90,
    );
    expect(airborne.invalidPolichineloLike).toBe(true);

    const land = detector.process(
      bodyAt(200, { ankleSpread: 0.35, legSpread: 0.35 }),
      makeArm(200, -0.6),
      200,
    );
    expect(land.completed).toBeNull();
    expect(land.status).toBe('invalid');
  });

  it('rejeita salto com braços elevados acima da cabeça/ombros', () => {
    const detector = new JumpRopeDetector(BASELINE);

    detector.process(bodyAt(0), makeArm(0, -0.6), 0);
    detector.process(
      bodyAt(90, { shoulderY: 0.25, hipY: 0.45, footY: 0.84 }),
      makeArm(90, 0.4),
      90,
    );
    const land = detector.process(bodyAt(200), makeArm(200, -0.6), 200);
    expect(land.completed).toBeNull();
    expect(land.status).toBe('invalid');
  });

  it('integra com MovementClassifier no modo Pula Corda sem exigir mãos/corda visíveis', () => {
    const classifier = new MovementClassifier('jump-rope', BASELINE);
    let confirmed = 0;

    const frames = [
      bodyAt(0),
      bodyAt(80, { shoulderY: 0.26, hipY: 0.46, footY: 0.85 }),
      bodyAt(180),
      bodyAt(280, { shoulderY: 0.26, hipY: 0.46, footY: 0.85 }),
      bodyAt(380),
    ];

    for (const body of frames) {
      const res = classifier.process({ body, arm: null, now: body.timestamp });
      if (res.confirmedJump) confirmed += 1;
    }

    expect(confirmed).toBe(2);
    expect(classifier.getConfirmedCount()).toBe(2);
    expect(classifier.getJumpRopePhase()).toBe('POINT_0');
  });
});
