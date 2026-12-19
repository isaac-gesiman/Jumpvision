import { describe, expect, it } from 'vitest';
import { ArmAnalyzer } from '../arm-analyzer';
import { makePoseWithWrists, type ArmMotion } from './helpers';

const BODY_SCALE = 0.2;

function runArmMotion(
  motion: ArmMotion,
  options: { durationMs?: number; handPresence?: number; bodyScale?: number; stepMs?: number } = {},
) {
  const analyzer = new ArmAnalyzer();
  const duration = options.durationMs ?? 1500;
  const step = options.stepMs ?? 20;
  const handPresence = options.handPresence ?? 0.8;
  const bodyScale = options.bodyScale ?? BODY_SCALE;

  for (let t = 0; t <= duration; t += step) {
    const pose = motion === 'none' ? null : makePoseWithWrists(t, motion);
    analyzer.add(pose, handPresence, t, bodyScale);
  }
  return analyzer;
}

describe('ArmAnalyzer', () => {
  it('reconhece movimento circular dos pulsos como gesto de corda', () => {
    const analyzer = runArmMotion('circle');
    const features = analyzer.getLast();

    expect(features.circularity).toBeGreaterThan(0.6);
    expect(features.activity).toBeGreaterThan(0.2);
    expect(features.directionConsistency).toBeGreaterThan(0.8);
    expect(features.score).toBeGreaterThan(0.55);
    expect(features.peakScore).toBeGreaterThanOrEqual(features.score);
    expect(features.symmetry).toBeGreaterThan(0.8);
    expect(features.handPresence).toBeCloseTo(0.8, 5);
    expect(features.windowMs).toBeGreaterThanOrEqual(280);
    expect(features.leftAmplitude).toBeGreaterThan(0.2);
    expect(features.rightAmplitude).toBeGreaterThan(0.2);
  });

  it('diferencia oscilação linear (sem círculo) de movimento circular', () => {
    const circle = runArmMotion('circle').getLast();
    const linear = runArmMotion('linear').getLast();

    // Braços subindo e descendo sem circular têm baixa circularidade.
    expect(linear.circularity).toBeLessThan(0.15);
    expect(linear.directionConsistency).toBeLessThan(0.3);
    expect(linear.activity).toBeGreaterThan(0.15);
    expect(linear.score).toBeLessThan(circle.score - 0.2);
  });

  it('reconhece abrir e fechar os braços lateralmente (sem círculo)', () => {
    const open = runArmMotion('open').getLast();
    expect(open.opening).toBeGreaterThan(0.5);
    expect(open.score).toBeGreaterThan(0.5);
    // Sem círculo, mas com abertura lateral válida.
    expect(open.circularity).toBeLessThan(0.15);

    // Subir/descer os braços linearmente não tem abertura lateral.
    const linear = runArmMotion('linear').getLast();
    expect(linear.opening).toBeLessThan(0.1);

    // Círculo continua sendo reconhecido como antes.
    const circle = runArmMotion('circle').getLast();
    expect(circle.circularity).toBeGreaterThan(0.6);
  });

  it('não pontua braços parados', () => {
    const analyzer = runArmMotion('none');
    const features = analyzer.getLast();

    expect(features.activity).toBe(0);
    expect(features.circularity).toBe(0);
    expect(features.score).toBeLessThan(0.25);
  });

  it('precisa de janela mínima antes de calcular características', () => {
    const analyzer = new ArmAnalyzer();
    // Apenas 4 amostras: insuficiente para estimar o movimento.
    for (let t = 0; t <= 60; t += 20) {
      analyzer.add(makePoseWithWrists(t, 'circle'), 0.8, t, BODY_SCALE);
    }
    const features = analyzer.getLast();
    expect(features.activity).toBe(0);
    expect(features.circularity).toBe(0);
    expect(features.score).toBe(0);
  });

  it('degrada suavemente quando os pulsos somem do quadro', () => {
    const analyzer = runArmMotion('circle');
    const before = analyzer.getLast().score;
    expect(before).toBeGreaterThan(0.55);

    const decayed = analyzer.add(null, 0.2, 1600, BODY_SCALE);
    expect(decayed.score).toBeCloseTo(before * 0.85, 6);
    expect(decayed.activity).toBe(analyzer.getLast().activity);
    expect(decayed.handPresence).toBeCloseTo(0.2, 5);

    const moreDecayed = analyzer.add(null, 0, 1700, BODY_SCALE);
    expect(moreDecayed.score).toBeLessThan(decayed.score);
  });

  it('ignora escala corporal degenerada', () => {
    const analyzer = runArmMotion('circle', { bodyScale: 0.01 });
    expect(analyzer.getLast().score).toBe(0);
    expect(analyzer.getLast().circularity).toBe(0);
  });

  it('reset limpa histórico e características', () => {
    const analyzer = runArmMotion('circle');
    expect(analyzer.getLast().score).toBeGreaterThan(0.5);
    analyzer.reset();
    const features = analyzer.getLast();
    expect(features.score).toBe(0);
    expect(features.peakScore).toBe(0);
    expect(features.activity).toBe(0);
    expect(features.windowMs).toBe(0);
  });
});
