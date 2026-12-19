import { describe, expect, it } from 'vitest';
import { ArmAnalyzer } from '../arm-analyzer';
import { MovementClassifier } from '../movement-classifier';
import { PolichineloDetector } from '../polichinelo-detector';
import type { ArmFeatures, BodyFeatures } from '../../types';
import { BASELINE, makeBody } from './helpers';

function makeArm(
  elevation: number,
  now: number,
  overrides: Partial<ArmFeatures> = {},
): ArmFeatures {
  return {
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

describe('PolichineloDetector — máquina de estados (Ponto 0 → 1 → 2 → 3 → 4)', () => {
  it('conta +1 ao completar o ciclo completo Ponto 0 → 1 → 2 → 3 → 4', () => {
    const detector = new PolichineloDetector();
    let t = 0;

    // Ponto 0 (Neutra): pernas juntas, braços abaixados
    const p0 = detector.process(bodyAt(t), makeArm(-0.6, t), t);
    expect(p0.phase).toBe('POINT_0');
    expect(p0.completed).toBeNull();

    // Ponto 1 (Impulso inicial): leve subida, pernas separando, braços abrindo
    t += 80;
    const p1 = detector.process(
      bodyAt(t, { shoulderY: 0.285, footY: 0.88, ankleSpread: 0.55, legSpread: 0.55 }),
      makeArm(-0.25, t),
      t,
    );
    expect(p1.phase).toBe('POINT_1');
    expect(p1.completed).toBeNull();

    // Ponto 2 (Pico / Abertura máxima): pernas > largura dos ombros, braços acima dos ombros
    t += 120;
    const p2 = detector.process(
      bodyAt(t, { shoulderY: 0.24, footY: 0.82, ankleSpread: 0.95, legSpread: 0.95 }),
      makeArm(0.45, t),
      t,
    );
    expect(p2.phase).toBe('POINT_2');
    expect(p2.reachedPeak).toBe(true);
    expect(p2.completed).toBeNull();

    // Ponto 3 (Transição de retorno): braços descendo, pernas fechando
    t += 110;
    const p3 = detector.process(
      bodyAt(t, { shoulderY: 0.28, footY: 0.87, ankleSpread: 0.58, legSpread: 0.58 }),
      makeArm(-0.18, t),
      t,
    );
    expect(p3.phase).toBe('POINT_3');
    expect(p3.completed).toBeNull();

    // Ponto 4 (Fechamento): retorno ao Ponto 0 -> soma +1 e reseta para Ponto 0
    t += 110;
    const p4 = detector.process(bodyAt(t), makeArm(-0.6, t), t);
    expect(p4.completed).not.toBeNull();
    expect(p4.completed!.cycleMs).toBe(340);
    expect(p4.phase).toBe('POINT_0');
  });

  it('conta +1 pulando o Ponto 3 opcional (Ponto 0 → 1 → 2 → 4) em alta velocidade (< 500 ms)', () => {
    const detector = new PolichineloDetector();
    let t = 0;

    detector.process(bodyAt(t), makeArm(-0.6, t), t);

    // Ciclo rápido de 320 ms (acima de 30 FPS sem cooldown longo)
    t += 70;
    detector.process(
      bodyAt(t, { shoulderY: 0.28, footY: 0.87, ankleSpread: 0.52, legSpread: 0.52 }),
      makeArm(-0.2, t),
      t,
    );

    t += 120;
    const p2 = detector.process(
      bodyAt(t, { shoulderY: 0.23, footY: 0.8, ankleSpread: 1.0, legSpread: 1.0 }),
      makeArm(0.5, t),
      t,
    );
    expect(p2.phase).toBe('POINT_2');

    t += 130;
    const p4 = detector.process(bodyAt(t), makeArm(-0.6, t), t);
    expect(p4.completed).not.toBeNull();
    expect(p4.completed!.cycleMs).toBeLessThan(500);
    expect(p4.phase).toBe('POINT_0');

    // Segundo ciclo rápido logo em seguida (sem cooldown longo bloqueando)
    t += 60;
    detector.process(
      bodyAt(t, { shoulderY: 0.23, footY: 0.8, ankleSpread: 1.0, legSpread: 1.0 }),
      makeArm(0.5, t),
      t,
    );
    t += 160;
    const second = detector.process(bodyAt(t), makeArm(-0.6, t), t);
    expect(second.completed).not.toBeNull();
  });

  it('não conta Pular Corda (pernas juntas, braços abaixo dos ombros) como Polichinelo', () => {
    const detector = new PolichineloDetector();
    let t = 0;

    detector.process(bodyAt(t), makeArm(-0.55, t), t);

    for (let i = 0; i < 4; i += 1) {
      t += 80;
      const air = detector.process(
        bodyAt(t, { shoulderY: 0.24, footY: 0.82, ankleSpread: 0.35, legSpread: 0.35 }),
        makeArm(-0.45, t),
        t,
      );
      expect(air.completed).toBeNull();
      expect(air.looksLikeJumpRope).toBe(true);

      t += 80;
      const land = detector.process(bodyAt(t), makeArm(-0.55, t), t);
      expect(land.completed).toBeNull();
      expect(land.phase).toBe('POINT_0');
    }
  });

  it('não conta se abrir as pernas sem elevar os braços acima dos ombros', () => {
    const detector = new PolichineloDetector();
    let t = 0;

    detector.process(bodyAt(t), makeArm(-0.6, t), t);
    t += 100;
    detector.process(
      bodyAt(t, { ankleSpread: 1.0, legSpread: 1.0, shoulderY: 0.24 }),
      makeArm(-0.35, t),
      t,
    );
    t += 120;
    const close = detector.process(bodyAt(t), makeArm(-0.6, t), t);
    expect(close.completed).toBeNull();
  });

  it('não conta se elevar os braços acima dos ombros sem abrir as pernas', () => {
    const detector = new PolichineloDetector();
    let t = 0;

    detector.process(bodyAt(t), makeArm(-0.6, t), t);
    t += 100;
    detector.process(
      bodyAt(t, { ankleSpread: 0.35, legSpread: 0.35, shoulderY: 0.24 }),
      makeArm(0.5, t),
      t,
    );
    t += 120;
    const close = detector.process(bodyAt(t), makeArm(-0.6, t), t);
    expect(close.completed).toBeNull();
  });

  it('integra com MovementClassifier no modo Polichinelo e ignora Pular Corda em silêncio', () => {
    const classifier = new MovementClassifier('shadow-rope', BASELINE);
    const analyzer = new ArmAnalyzer();
    let t = 0;

    // Simula um polichinelo completo
    const frames = [
      { body: bodyAt(0), arm: makeArm(-0.6, 0) },
      { body: bodyAt(70, { shoulderY: 0.28, footY: 0.87, ankleSpread: 0.55, legSpread: 0.55 }), arm: makeArm(-0.2, 70) },
      { body: bodyAt(180, { shoulderY: 0.23, footY: 0.8, ankleSpread: 1.0, legSpread: 1.0 }), arm: makeArm(0.45, 180) },
      { body: bodyAt(290, { shoulderY: 0.28, footY: 0.87, ankleSpread: 0.55, legSpread: 0.55 }), arm: makeArm(-0.2, 290) },
      { body: bodyAt(390), arm: makeArm(-0.6, 390) },
    ];

    let confirmed = 0;
    for (const f of frames) {
      t = f.body.timestamp;
      const result = classifier.process({ body: f.body, arm: f.arm, now: t });
      if (result.confirmedJump) confirmed += 1;
    }

    expect(confirmed).toBe(1);
    expect(classifier.getConfirmedCount()).toBe(1);
    expect(classifier.getPolichineloPhase()).toBe('POINT_0');
    void analyzer;
  });
});
