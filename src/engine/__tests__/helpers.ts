import type {
  BodyFeatures,
  CalibrationBaseline,
  NormalizedLandmark,
} from '../../types';
import type { JumpCycleEvent } from '../jump-counter';

export const BASELINE: CalibrationBaseline = {
  hipY: 0.5,
  shoulderY: 0.3,
  floorY: 0.9,
  bodyScale: 0.2,
  kneeAngle: 170,
  capturedAt: 0,
  quality: 0.9,
};

export function makeBody(
  timestamp: number,
  overrides: Partial<BodyFeatures> = {},
): BodyFeatures {
  return {
    timestamp,
    hipY: 0.5,
    shoulderY: 0.3,
    ankleY: 0.82,
    footY: 0.9,
    leftFootY: 0.9,
    rightFootY: 0.9,
    bodyScale: 0.2,
    bodyHeight: 0.55,
    hipLift: 0,
    footClearance: 0,
    legSpread: 0.35,
    kneeAngle: 170,
    hipVelocity: 0,
    footVelocity: 0,
    horizontalVelocity: 0,
    confidence: 0.92,
    fullBodyVisible: true,
    feetVisible: true,
    headVisible: true,
    framing: 'good',
    brightness: 0.6,
    shoulderTilt: 0,
    centerX: 0.5,
    torsoAngle: 0,
    ...overrides,
  };
}

/** Corpo em pé, sem movimento, com timestamp informado. */
export function standingBody(timestamp: number): BodyFeatures {
  return makeBody(timestamp);
}

export interface JumpProcess {
  process(body: BodyFeatures, now: number): JumpCycleEvent;
}

export interface JumpRunResult {
  endAt: number;
  candidate: JumpCycleEvent | null;
  events: JumpCycleEvent[];
  rejected: JumpCycleEvent[];
}

export interface JumpOptions {
  airFrames?: number;
  maxGuard?: number;
  openLegs?: boolean;
  /**
   * Voo de fechamento do polichinelo: as pernas começam abertas e fecham no
   * ar, pousando juntas. Serve para testar que só o pouso aberto conta.
   */
  closeLegsInAir?: boolean;
  /**
   * Pico de abertura das pernas (escala de tronco). Padrão 1,05 (abertura
   * completa). Valores menores simulam abertura parcial.
   */
  openSpread?: number;
}

/**
 * Simula um ciclo completo de salto: 2 frames de impulsão (ombros sobem),
 * frames no ar, aterrissagem e frames de confirmação, avançando em passos de
 * `stepMs`. Os ombros são o sinal de subida do corpo; quadril e pés acompanham.
 * No Pula Chinelo, o pouso ocorre com as pernas abertas (ou fechando, quando
 * `closeLegsInAir`).
 */
export function performJump(
  target: JumpProcess,
  startAt: number,
  stepMs = 20,
  options: JumpOptions = {},
): JumpRunResult {
  const airFrames = options.airFrames ?? Math.max(4, Math.ceil(100 / stepMs) - 1);
  const openLegs = options.openLegs ?? true;
  const closeLegsInAir = options.closeLegsInAir ?? false;
  const peak = options.openSpread ?? 1.05;
  const landingSpread = openLegs && !closeLegsInAir ? peak : 0.35;
  const events: JumpCycleEvent[] = [];
  let t = startAt;

  const push = (
    overrides: Partial<BodyFeatures>,
    advance = true,
  ): JumpCycleEvent => {
    const event = target.process(makeBody(t, overrides), t);
    events.push(event);
    if (advance) t += stepMs;
    return event;
  };

  const rest = 0.35;
  const takeoffSpread = closeLegsInAir
    ? 0.85
    : openLegs
      ? options.openSpread !== undefined
        ? rest + (peak - rest) * 0.4
        : 0.55
      : rest;
  const takeoffSpread2 = closeLegsInAir
    ? 0.7
    : openLegs
      ? options.openSpread !== undefined
        ? rest + (peak - rest) * 0.75
        : 0.75
      : rest;
  const closingSpread = (index: number) =>
    closeLegsInAir ? Math.max(0.35, 0.55 - index * 0.08) : null;

  // Impulsão: ombros, quadril e pés sobem em dois frames consecutivos.
  push({
    shoulderY: 0.285,
    hipY: 0.48,
    footY: 0.875,
    leftFootY: 0.875,
    rightFootY: 0.875,
    legSpread: takeoffSpread,
  });
  push({
    shoulderY: 0.27,
    hipY: 0.47,
    footY: 0.87,
    leftFootY: 0.87,
    rightFootY: 0.87,
    legSpread: takeoffSpread2,
  });

  // Fase no ar (com as pernas abertas quando o gesto pede abertura).
  for (let i = 0; i < airFrames; i += 1) {
    push({
      shoulderY: 0.22,
      hipY: 0.42,
      footY: 0.8,
      leftFootY: 0.8,
      rightFootY: 0.8,
      legSpread: closeLegsInAir
        ? closingSpread(i)!
        : openLegs
          ? i % 2 === 0
            ? peak
            : options.openSpread !== undefined
              ? rest + (peak - rest) * 0.9
              : 0.9
          : rest,
    });
  }

  // Aterrissagem: pernas abertas no pouso (ou fechadas no voo de fechamento).
  push({
    shoulderY: 0.3,
    hipY: 0.5,
    footY: 0.9,
    kneeAngle: 150,
    legSpread: landingSpread,
  });

  // Confirmação: precisa de frames estabilizados no chão após `confirmMs`.
  const guard = options.maxGuard ?? 14;
  let candidate: JumpCycleEvent | null = null;
  for (let i = 0; i < guard; i += 1) {
    const event = push({
      shoulderY: 0.3,
      hipY: 0.5,
      footY: 0.9,
      kneeAngle: 152,
      legSpread: landingSpread,
    });
    if (event.type === 'candidate') {
      candidate = event;
      break;
    }
    if (event.type === 'rejected') {
      break;
    }
  }

  return {
    endAt: t,
    candidate,
    events,
    rejected: events.filter((event) => event.type === 'rejected'),
  };
}

/** Salto curto demais: contato com o chão antes do tempo mínimo no ar. */
export function performShortHop(
  target: JumpProcess,
  startAt: number,
  stepMs = 20,
): { endAt: number; events: JumpCycleEvent[] } {
  const events: JumpCycleEvent[] = [];
  let t = startAt;
  const push = (overrides: Partial<BodyFeatures>): JumpCycleEvent => {
    const event = target.process(makeBody(t, overrides), t);
    events.push(event);
    t += stepMs;
    return event;
  };

  push({ shoulderY: 0.285, hipY: 0.48, footY: 0.875, leftFootY: 0.875, rightFootY: 0.875 });
  push({ shoulderY: 0.27, hipY: 0.47, footY: 0.87, leftFootY: 0.87, rightFootY: 0.87 });
  // Um único frame no ar e retorno imediato ao chão.
  push({ shoulderY: 0.25, hipY: 0.44, footY: 0.83, leftFootY: 0.83, rightFootY: 0.83 });
  push({ shoulderY: 0.3, hipY: 0.5, footY: 0.9 });
  push({ shoulderY: 0.3, hipY: 0.5, footY: 0.9 });
  push({ shoulderY: 0.3, hipY: 0.5, footY: 0.9 });
  push({ shoulderY: 0.3, hipY: 0.5, footY: 0.9 });
  return { endAt: t, events };
}

export type ArmMotion = 'circle' | 'linear' | 'open' | 'none';

/**
 * Gera 33 landmarks com ombros fixos e pulsos descrevendo um círculo
 * (movimento de corda), uma oscilação linear vertical ou parados.
 */
export function makePoseWithWrists(
  now: number,
  motion: ArmMotion,
  options: { amplitude?: number } = {},
): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.9,
  }));

  const shoulderY = 0.32;
  const leftShoulderX = 0.44;
  const rightShoulderX = 0.56;
  const amplitude = options.amplitude ?? 0.12;
  const seconds = now / 1000;

  landmarks[11] = { x: leftShoulderX, y: shoulderY, z: 0, visibility: 0.95 };
  landmarks[12] = { x: rightShoulderX, y: shoulderY, z: 0, visibility: 0.95 };

  let leftWrist: { x: number; y: number };
  let rightWrist: { x: number; y: number };

  if (motion === 'circle') {
    const angle = seconds * Math.PI * 2 * 1.25;
    const rx = amplitude;
    const ry = amplitude;
    leftWrist = {
      x: leftShoulderX + Math.cos(angle) * rx,
      y: shoulderY + Math.sin(angle) * ry,
    };
    rightWrist = {
      x: rightShoulderX + Math.cos(angle + Math.PI) * rx,
      y: shoulderY + Math.sin(angle + Math.PI) * ry,
    };
  } else if (motion === 'linear') {
    const offset = Math.sin(seconds * Math.PI * 2 * 1.25) * amplitude;
    leftWrist = { x: leftShoulderX, y: shoulderY + offset };
    rightWrist = { x: rightShoulderX, y: shoulderY + offset };
  } else if (motion === 'open') {
    // Braços abrindo e fechando lateralmente (sem círculo).
    const open = 0.5 + 0.5 * Math.sin(seconds * Math.PI * 2 * 1.25);
    const reach = 0.05 + amplitude * 1.2 * open;
    leftWrist = { x: leftShoulderX - reach, y: shoulderY + 0.12 };
    rightWrist = { x: rightShoulderX + reach, y: shoulderY + 0.12 };
  } else {
    leftWrist = { x: leftShoulderX, y: shoulderY + 0.14 };
    rightWrist = { x: rightShoulderX, y: shoulderY + 0.14 };
  }

  landmarks[15] = { ...leftWrist, z: 0, visibility: 0.95 };
  landmarks[16] = { ...rightWrist, z: 0, visibility: 0.95 };
  // Cotovelos entre ombros e pulsos, para manter uma pose anatomicamente plausível.
  landmarks[13] = {
    x: (leftShoulderX + leftWrist.x) / 2,
    y: (shoulderY + leftWrist.y) / 2,
    z: 0,
    visibility: 0.9,
  };
  landmarks[14] = {
    x: (rightShoulderX + rightWrist.x) / 2,
    y: (shoulderY + rightWrist.y) / 2,
    z: 0,
    visibility: 0.9,
  };

  return landmarks;
}
