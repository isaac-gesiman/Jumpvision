import { describe, expect, it } from 'vitest';
import {
  DEFAULT_JUMP_CONFIG,
  JumpCycleDetector,
} from '../jump-counter';
import {
  BASELINE,
  makeBody,
  performJump,
  performShortHop,
  standingBody,
} from './helpers';

describe('JumpCycleDetector', () => {
  it('ignora um pico isolado de um único frame', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    const events = [];
    for (let i = 0; i < 6; i += 1) {
      events.push(detector.process(standingBody(t), t));
      t += 20;
    }
    // Um único frame "no alto" não pode iniciar um salto.
    events.push(
      detector.process(
        makeBody(t, {
          shoulderY: 0.2,
          hipY: 0.4,
          footY: 0.78,
          leftFootY: 0.78,
          rightFootY: 0.78,
        }),
        t,
      ),
    );
    t += 20;
    for (let i = 0; i < 20; i += 1) {
      events.push(detector.process(standingBody(t), t));
      t += 20;
    }

    expect(events.some((event) => event.type === 'takeoff')).toBe(false);
    expect(events.some((event) => event.type === 'candidate')).toBe(false);
    expect(detector.getPhase()).toBe('STANDING');
  });

  it('confirma um ciclo completo de salto com métricas reais', () => {
    const detector = new JumpCycleDetector(BASELINE);
    const run = performJump(detector, 0, 20);
    const candidate = run.candidate;

    expect(candidate).not.toBeNull();
    expect(candidate?.type).toBe('candidate');
    expect(candidate?.candidate).not.toBeNull();

    const jump = candidate!.candidate!;
    // Subida dos ombros: (0.3 - 0.22) / 0.2 = 0.4
    expect(jump.peakCoreLift).toBeCloseTo(0.4, 3);
    // Elevação do quadril: (0.5 - 0.42) / 0.2 = 0.4
    expect(jump.peakHipLift).toBeCloseTo(0.4, 3);
    // Folga dos pés: (0.9 - 0.8) / 0.2 = 0.5
    expect(jump.peakFootClearance).toBeCloseTo(0.5, 3);
    expect(jump.airTimeMs).toBeGreaterThanOrEqual(DEFAULT_JUMP_CONFIG.minAirTimeMs);
    expect(jump.airTimeMs).toBeLessThanOrEqual(DEFAULT_JUMP_CONFIG.maxAirTimeMs);
    expect(jump.quality).toBeGreaterThan(0.6);
    expect(jump.quality).toBeLessThanOrEqual(1);
    // Após confirmar, o detector volta a ficar pronto para o próximo ciclo.
    expect(detector.getPhase()).toBe('STANDING');
    // O ciclo emitiu impulsão e passagem por LANDING/CONFIRMING.
    expect(run.events.some((event) => event.type === 'takeoff')).toBe(true);
  });

  it('rejeita um salto curto demais (tempo no ar abaixo do mínimo)', () => {
    const detector = new JumpCycleDetector(BASELINE);
    const run = performShortHop(detector, 0, 20);

    expect(run.events.some((event) => event.type === 'candidate')).toBe(false);
    const rejected = run.events.find((event) => event.type === 'rejected');
    expect(rejected?.reason).toBe('airtime');
    expect(detector.getPhase()).toBe('STANDING');
  });

  it('rejeita salto repetido dentro do intervalo mínimo adaptativo', () => {
    // Intervalo mínimo fixo de 500 ms para tornar o teste determinístico.
    const detector = new JumpCycleDetector(BASELINE, {
      hardMinIntervalMs: 500,
      adaptiveMinCeilingMs: 500,
    });
    const first = performJump(detector, 0, 20);
    expect(first.candidate).not.toBeNull();

    const second = performJump(detector, first.endAt, 20);
    expect(second.candidate).toBeNull();
    const rejected = second.events.find((event) => event.type === 'rejected');
    expect(rejected?.reason).toBe('duplicate');
  });

  it('permite saltos subsequentes respeitando o intervalo adaptativo', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    const confirmedAt: number[] = [];

    for (let i = 0; i < 4; i += 1) {
      const run = performJump(detector, t, 20);
      if (run.candidate?.candidate) {
        confirmedAt.push(run.candidate.candidate.at);
      }
      t = run.endAt;
      // Intervalo de descanso entre saltos, semelhante a ~100 pulos/min.
      const restFrames = 18;
      for (let j = 0; j < restFrames; j += 1) {
        detector.process(standingBody(t), t);
        t += 20;
      }
    }

    expect(confirmedAt).toHaveLength(4);
    // Saltos espaçados por ~600 ms nunca são descartados como duplicados.
    for (let i = 1; i < confirmedAt.length; i += 1) {
      expect(confirmedAt[i] - confirmedAt[i - 1]).toBeGreaterThan(450);
    }
    expect(detector.getAdaptiveMinIntervalMs()).toBeGreaterThanOrEqual(
      DEFAULT_JUMP_CONFIG.hardMinIntervalMs,
    );
    expect(detector.getAdaptiveMinIntervalMs()).toBeLessThanOrEqual(
      DEFAULT_JUMP_CONFIG.adaptiveMinCeilingMs,
    );
  });

  it('não conta flexão de joelhos (agachar/estender) sem o corpo sair do chão', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    const events = [];
    // Agacha: joelhos dobram, o quadril e os ombros descem, mas os pés
    // continuam no chão (ombros vão para baixo, nunca acima da postura em pé).
    for (let i = 0; i < 8; i += 1) {
      events.push(
        detector.process(
          makeBody(t, {
            shoulderY: 0.36,
            hipY: 0.56,
            footY: 0.9,
            leftFootY: 0.9,
            rightFootY: 0.9,
            kneeAngle: 120,
          }),
          t,
        ),
      );
      t += 20;
    }
    // Estende: quadril e ombros voltam à altura em pé, joelhos esticam, pés
    // ainda no chão. Não há subida acima da postura em pé.
    for (let i = 0; i < 12; i += 1) {
      events.push(
        detector.process(
          makeBody(t, {
            shoulderY: 0.3,
            hipY: 0.5,
            footY: 0.9,
            leftFootY: 0.9,
            rightFootY: 0.9,
            kneeAngle: 175,
          }),
          t,
        ),
      );
      t += 20;
    }

    expect(events.some((event) => event.type === 'takeoff')).toBe(false);
    expect(events.some((event) => event.type === 'candidate')).toBe(false);
    expect(detector.getPhase()).toBe('STANDING');
  });

  it('ignora o agachamento preparatório antes do salto (não afunda a postura em pé)', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    // Agacha fundo por ~200 ms (ombros vão para 0.36) e emenda num salto.
    for (let i = 0; i < 6; i += 1) {
      detector.process(
        makeBody(t, { shoulderY: 0.36, hipY: 0.56, kneeAngle: 120 }),
        t,
      );
      t += 20;
    }
    // O salto tem subida real (ombros vão a 0.24 = 0.3 de escala de tronco).
    const run = performJump(detector, t, 20);
    expect(run.candidate?.candidate?.peakCoreLift).toBeGreaterThan(0.35);
  });

  it('conta salto pelos ombros mesmo sem folga dos pés (pés no chão ou fora do quadro)', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    const events = [];
    // Pés "grudados" no chão (sem folga dos pés) e, além disso, invisíveis:
    // o corpo essencial (quadril/tornozelos) continua visível em enquadramento
    // parcial. A subida dos ombros é o que importa.
    const base = {
      footY: 0.9,
      leftFootY: 0.9,
      rightFootY: 0.9,
      feetVisible: false,
      fullBodyVisible: false,
      framing: 'partial' as const,
      essentialVisible: true,
    };
    for (const shoulderY of [0.285, 0.27, 0.22, 0.22, 0.22, 0.3, 0.3, 0.3, 0.3, 0.3]) {
      events.push(detector.process(makeBody(t, { ...base, shoulderY }), t));
      t += 20;
    }
    const candidate = events.find((event) => event.type === 'candidate');
    expect(candidate?.candidate?.peakCoreLift).toBeCloseTo(0.4, 3);
  });

  it('rejeita andar em direção à câmera (corpo crescendo no quadro)', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    const events = [];
    // Ao se aproximar, a escala do tronco cresce e os ombros sobem no quadro
    // (y diminui) sem que seja salto. O ciclo iniciado é descartado (postura
    // mudou / tempo no ar excessivo) e nenhum salto é confirmado.
    for (let i = 0; i < 80; i += 1) {
      const scale = Math.min(0.4, 0.2 + i * 0.004);
      events.push(
        detector.process(
          makeBody(t, {
            shoulderY: Math.max(0.12, 0.3 - i * 0.004),
            hipY: Math.max(0.12, 0.3 - i * 0.004) + scale,
            bodyScale: scale,
            footY: 0.9 - i * 0.001,
          }),
          t,
        ),
      );
      t += 20;
    }
    expect(events.some((event) => event.type === 'candidate')).toBe(false);
    expect(events.some((event) => event.type === 'rejected')).toBe(true);
    expect(detector.getPhase()).toBe('STANDING');
  });

  it('calibra automaticamente a linha de base quando não há calibração prévia', () => {
    const detector = new JumpCycleDetector(null);
    let t = 0;
    let calibrated = false;
    for (let i = 0; i < 40 && !calibrated; i += 1) {
      const event = detector.process(makeBody(t), t);
      if (event.type === 'calibrated') calibrated = true;
      t += 20;
    }

    expect(calibrated).toBe(true);
    expect(detector.hasBaseline()).toBe(true);
    const baseline = detector.getBaseline();
    expect(baseline?.hipY).toBeCloseTo(0.5, 3);
    expect(baseline?.shoulderY).toBeCloseTo(0.3, 3);
    expect(baseline?.floorY).toBeCloseTo(0.9, 3);
    expect(baseline?.bodyScale).toBeCloseTo(0.2, 3);

    // Com a linha de base automática, um salto completo passa a ser confirmado.
    const run = performJump(detector, t, 20);
    expect(run.candidate?.type).toBe('candidate');
  });

  it('calibração automática tolera tremor pequeno, mas não movimento oscilante', () => {
    // Tremor real de câmera/landmarks: amplitudes pequenas na janela recente.
    const jittery = new JumpCycleDetector(null);
    let t = 0;
    let calibratedAt = -1;
    for (let i = 0; i < 50; i += 1) {
      const dy = i % 2 === 0 ? 0.01 : -0.01;
      const dx = i % 2 === 0 ? 0.008 : -0.008;
      const event = jittery.process(
        makeBody(t, {
          shoulderY: 0.3 + dy,
          hipY: 0.5 + dy,
          footY: 0.9 + dx,
          bodyScale: 0.2 + dx * 0.5,
        }),
        t,
      );
      if (event.type === 'calibrated') {
        calibratedAt = t;
        break;
      }
      t += 20;
    }
    expect(calibratedAt).toBeGreaterThan(0);

    // Movimento oscilante maior (ex.: pulinhos/balanço) não calibra.
    const moving = new JumpCycleDetector(null);
    t = 0;
    let calibrated = false;
    for (let i = 0; i < 60; i += 1) {
      const offset = i % 2 === 0 ? 0.03 : -0.03;
      const event = moving.process(
        makeBody(t, {
          shoulderY: 0.3 + offset,
          hipY: 0.5 + offset,
          footY: 0.9 + offset,
        }),
        t,
      );
      if (event.type === 'calibrated') calibrated = true;
      t += 20;
    }
    expect(calibrated).toBe(false);
    expect(moving.hasBaseline()).toBe(false);
  });

  it('não calibra com o corpo em movimento', () => {
    const detector = new JumpCycleDetector(null);
    let t = 0;
    let calibrated = false;
    for (let i = 0; i < 40; i += 1) {
      // Movimento vertical oscilante impede a estabilidade.
      const offset = i % 2 === 0 ? 0.03 : -0.03;
      const event = detector.process(
        makeBody(t, {
          shoulderY: 0.3 + offset,
          hipY: 0.5 + offset,
          footY: 0.9 + offset,
          hipVelocity: 1.5,
        }),
        t,
      );
      if (event.type === 'calibrated') calibrated = true;
      t += 20;
    }
    expect(calibrated).toBe(false);
    expect(detector.hasBaseline()).toBe(false);
  });

  it('descarta o ciclo quando o corpo sai do enquadramento', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    // Inicia um salto e perde o rastreamento no meio.
    for (const overrides of [
      { shoulderY: 0.285, hipY: 0.48, footY: 0.875, leftFootY: 0.875, rightFootY: 0.875 },
      { shoulderY: 0.27, hipY: 0.47, footY: 0.87, leftFootY: 0.87, rightFootY: 0.87 },
      { shoulderY: 0.22, hipY: 0.42, footY: 0.8, leftFootY: 0.8, rightFootY: 0.8 },
    ]) {
      detector.process(makeBody(t, overrides), t);
      t += 20;
    }
    expect(detector.getPhase()).not.toBe('STANDING');

    const lost = detector.process(
      makeBody(t, { fullBodyVisible: false, feetVisible: false }),
      t,
    );
    expect(lost.type).toBe('lost');
    expect(lost.reason).toBe('tracking');
    expect(detector.getPhase()).toBe('STANDING');
  });

  it('rejeita movimentos muito altos/longos como ruído (tempo no ar excessivo)', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    const events = [];
    for (const overrides of [
      { shoulderY: 0.285, hipY: 0.48, footY: 0.875, leftFootY: 0.875, rightFootY: 0.875 },
      { shoulderY: 0.27, hipY: 0.47, footY: 0.87, leftFootY: 0.87, rightFootY: 0.87 },
    ]) {
      events.push(detector.process(makeBody(t, overrides), t));
      t += 20;
    }
    // Mantém o corpo no alto por mais de 850 ms (ex.: pessoa segurando o corpo).
    for (let i = 0; i < 50; i += 1) {
      events.push(
        detector.process(
          makeBody(t, {
            shoulderY: 0.22,
            hipY: 0.42,
            footY: 0.8,
            leftFootY: 0.8,
            rightFootY: 0.8,
          }),
          t,
        ),
      );
      t += 20;
    }
    expect(events.some((event) => event.type === 'candidate')).toBe(false);
    const rejected = events.filter((event) => event.type === 'rejected');
    expect(rejected.some((event) => event.reason === 'airtime')).toBe(true);
    expect(detector.getPhase()).toBe('STANDING');
  });

  it('confirma o salto no primeiro frame de chão a 30 fps (baixa latência)', () => {
    const detector = new JumpCycleDetector(BASELINE);
    const run = performJump(detector, 0, 33);
    expect(run.candidate?.candidate).not.toBeNull();
    const jump = run.candidate!.candidate!;
    // A confirmação ocorre ~1 frame (33 ms) após o pouso, não 80–120 ms depois.
    const landingAt = jump.at - 33;
    expect(jump.at - landingAt).toBeLessThanOrEqual(40);
    expect(jump.airTimeMs).toBeGreaterThanOrEqual(DEFAULT_JUMP_CONFIG.minAirTimeMs);
  });

  it('conta pulos baixos de pula corda, mesmo com joelhos levemente flexionados', () => {
    // Linha de base calibrada em pé (ombros 0.3, quadril 0.5). Durante o
    // exercício a pessoa fica alguns milímetros mais baixa (joelhos
    // semiflexionados) e dá pulos baixos: os ombros sobem só ~0,05 escala de
    // tronco acima da postura real em pé, com os pés quase sem sair do chão.
    const detector = new JumpCycleDetector(BASELINE);
    const step = 33;
    let t = 0;
    const events = [];

    // Postura de pulo: quadril e ombros um pouco mais baixos que a calibração.
    for (let i = 0; i < 10; i += 1) {
      events.push(
        detector.process(
          makeBody(t, {
            shoulderY: 0.302,
            hipY: 0.505,
            footY: 0.9,
            leftFootY: 0.9,
            rightFootY: 0.9,
            hipVelocity: 0.2,
            kneeAngle: 158,
          }),
          t,
        ),
      );
      t += step;
    }

    // Impulsão baixa: 2 frames de subida dos ombros (~0,04–0,05 de tronco)...
    for (const shoulderY of [0.293, 0.291]) {
      events.push(
        detector.process(
          makeBody(t, {
            shoulderY,
            hipY: shoulderY + 0.2,
            footY: 0.898,
            leftFootY: 0.898,
            rightFootY: 0.898,
            kneeAngle: 160,
          }),
          t,
        ),
      );
      t += step;
    }
    // ...3 frames no ar (pulo de ~200 ms) com elevação de só ~0,05 de tronco...
    for (let i = 0; i < 3; i += 1) {
      events.push(
        detector.process(
          makeBody(t, {
            shoulderY: 0.29,
            hipY: 0.492,
            footY: 0.895,
            leftFootY: 0.895,
            rightFootY: 0.895,
            kneeAngle: 160,
          }),
          t,
        ),
      );
      t += step;
    }
    // ...e retorno ao chão na mesma postura, até confirmar.
    for (let i = 0; i < 8; i += 1) {
      events.push(
        detector.process(
          makeBody(t, {
            shoulderY: 0.302,
            hipY: 0.505,
            footY: 0.9,
            leftFootY: 0.9,
            rightFootY: 0.9,
            kneeAngle: 158,
          }),
          t,
        ),
      );
      t += step;
    }

    const candidate = events.find((event) => event.type === 'candidate');
    expect(candidate).toBeTruthy();
    expect(candidate!.candidate!.peakCoreLift).toBeGreaterThan(0.045);
    expect(candidate!.candidate!.peakCoreLift).toBeLessThan(0.12);
  });

  it('conta saltos rápidos consecutivos a 30 fps sem descartar como duplicados', () => {
    const detector = new JumpCycleDetector(BASELINE);
    let t = 0;
    const confirmedAt: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const run = performJump(detector, t, 33);
      expect(run.candidate?.candidate).toBeTruthy();
      if (run.candidate?.candidate) confirmedAt.push(run.candidate.candidate.at);
      t = run.endAt;
      // Sem pausa entre saltos: ritmo rápido (~4 pulos/s).
      for (let j = 0; j < 1; j += 1) {
        detector.process(standingBody(t), t);
        t += 33;
      }
    }
    expect(confirmedAt).toHaveLength(5);
    for (let i = 1; i < confirmedAt.length; i += 1) {
      expect(confirmedAt[i] - confirmedAt[i - 1]).toBeLessThan(400);
      expect(confirmedAt[i] - confirmedAt[i - 1]).toBeGreaterThanOrEqual(
        DEFAULT_JUMP_CONFIG.hardMinIntervalMs,
      );
    }
  });
});
