import type {
  BodyFeatures,
  FramingStatus,
  HandObservation,
  NormalizedLandmark,
} from '../types';
import { angleAt, clamp, distance2D, lerp } from '../utils/math';

const KEY_LANDMARKS = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFoot: 31,
  rightFoot: 32,
} as const;

export class LandmarkSmoother {
  private previous: NormalizedLandmark[] | null = null;
  private previousAt = 0;

  reset(): void {
    this.previous = null;
    this.previousAt = 0;
  }

  smooth(
    landmarks: NormalizedLandmark[],
    now: number,
  ): NormalizedLandmark[] {
    if (!this.previous || this.previous.length !== landmarks.length) {
      this.previous = landmarks.map((landmark) => ({ ...landmark }));
      this.previousAt = now;
      return this.previous.map((landmark) => ({ ...landmark }));
    }

    const dt = clamp(now - this.previousAt, 1, 80);
    const dtSec = dt / 1000;
    // Filtro adaptativo de baixa latência: ~0,78 de resposta por frame a 30 fps
    // (antes ~0,29, que adicionava 2–3 frames de atraso). Em movimento rápido o
    // ganho sobe ainda mais, então o esqueleto e a contagem acompanham o corpo.
    const baseAlpha = 1 - Math.exp(-dt / 22);
    const result: NormalizedLandmark[] = [];

    for (let i = 0; i < landmarks.length; i += 1) {
      const current = landmarks[i];
      const previous = this.previous[i];
      const movement = Math.hypot(current.x - previous.x, current.y - previous.y);
      const speed = movement / dtSec;
      const alpha = clamp(baseAlpha + speed * 0.08, 0.6, 0.98);
      result.push({
        x: lerp(previous.x, current.x, alpha),
        y: lerp(previous.y, current.y, alpha),
        z: lerp(previous.z ?? 0, current.z ?? 0, alpha),
        visibility: lerp(
          previous.visibility ?? 1,
          current.visibility ?? 1,
          Math.min(1, baseAlpha * 2),
        ),
        presence: current.presence,
      });
    }

    this.previous = result;
    this.previousAt = now;
    return result;
  }
}

function visibility(landmark: NormalizedLandmark | undefined): number {
  if (!landmark) return 0;
  return landmark.visibility ?? 1;
}

function midpoint(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
): { x: number; y: number } {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function computeBodyFeatures(
  landmarks: NormalizedLandmark[],
  now: number,
  brightness: number,
  previous: BodyFeatures | null,
): BodyFeatures | null {
  if (landmarks.length < 33) return null;

  const nose = landmarks[KEY_LANDMARKS.nose];
  const leftShoulder = landmarks[KEY_LANDMARKS.leftShoulder];
  const rightShoulder = landmarks[KEY_LANDMARKS.rightShoulder];
  const leftHip = landmarks[KEY_LANDMARKS.leftHip];
  const rightHip = landmarks[KEY_LANDMARKS.rightHip];
  const leftKnee = landmarks[KEY_LANDMARKS.leftKnee];
  const rightKnee = landmarks[KEY_LANDMARKS.rightKnee];
  const leftAnkle = landmarks[KEY_LANDMARKS.leftAnkle];
  const rightAnkle = landmarks[KEY_LANDMARKS.rightAnkle];
  const leftHeel = landmarks[KEY_LANDMARKS.leftHeel];
  const rightHeel = landmarks[KEY_LANDMARKS.rightHeel];
  const leftFoot = landmarks[KEY_LANDMARKS.leftFoot];
  const rightFoot = landmarks[KEY_LANDMARKS.rightFoot];

  const shoulderMid = midpoint(leftShoulder, rightShoulder);
  const hipMid = midpoint(leftHip, rightHip);
  const ankleMid = midpoint(leftAnkle, rightAnkle);

  const bodyScale = distance2D(shoulderMid, hipMid);
  const bodyHeight = distance2D(shoulderMid, ankleMid);
  if (bodyScale < 0.012) return null;

  const kneeAngle =
    (angleAt(leftHip, leftKnee, leftAnkle) +
      angleAt(rightHip, rightKnee, rightAnkle)) /
    2;

  const leftFootY = (leftHeel.y + leftFoot.y) / 2;
  const rightFootY = (rightHeel.y + rightFoot.y) / 2;

  const relevant = [
    nose,
    leftShoulder,
    rightShoulder,
    leftHip,
    rightHip,
    leftKnee,
    rightKnee,
    leftAnkle,
    rightAnkle,
    leftHeel,
    rightHeel,
    leftFoot,
    rightFoot,
  ];

  const confidence = clamp(
    relevant.reduce((sum, landmark) => sum + visibility(landmark), 0) /
      relevant.length,
    0,
    1,
  );

  const inFrame = (landmark: NormalizedLandmark, margin = 0.035): boolean =>
    landmark.x > -margin &&
    landmark.x < 1 + margin &&
    landmark.y > -margin &&
    landmark.y < 1 + margin;

  const headVisible =
    visibility(nose) > 0.45 && nose.y > -0.02 && nose.y < 0.42 && inFrame(nose);
  const upperVisible =
    visibility(leftShoulder) > 0.5 &&
    visibility(rightShoulder) > 0.5 &&
    visibility(leftHip) > 0.5 &&
    visibility(rightHip) > 0.5;
  const legsVisible =
    visibility(leftKnee) > 0.45 &&
    visibility(rightKnee) > 0.45 &&
    visibility(leftAnkle) > 0.45 &&
    visibility(rightAnkle) > 0.45;
  const feetVisible =
    visibility(leftHeel) > 0.4 &&
    visibility(rightHeel) > 0.4 &&
    visibility(leftFoot) > 0.4 &&
    visibility(rightFoot) > 0.4 &&
    leftFootY > 0.03 &&
    rightFootY > 0.03 &&
    leftFootY < 0.997 &&
    rightFootY < 0.997 &&
    inFrame(leftFoot, 0.025) &&
    inFrame(rightFoot, 0.025);

  // Sem os pontos dos pés, o tornozelo ainda dá uma referência estável do
  // chão/altura em vez de manter coordenadas antigas ou ruidosas.
  const footY = feetVisible
    ? (leftFootY + rightFootY) / 2
    : ankleMid.y;

  // Abertura lateral das pernas: distância horizontal entre tornozelos/pés,
  // normalizada pela escala do tronco para não depender da distância à câmera.
  const leftFootCenterX = (leftHeel.x + leftFoot.x) / 2;
  const rightFootCenterX = (rightHeel.x + rightFoot.x) / 2;
  const ankleSpread = Math.abs(leftAnkle.x - rightAnkle.x) / bodyScale;
  const shoulderWidth = distance2D(leftShoulder, rightShoulder) / bodyScale;
  const hipWidth = distance2D(leftHip, rightHip) / bodyScale;
  const legSpread =
    ((Math.abs(leftAnkle.x - rightAnkle.x) +
      Math.abs(leftFootCenterX - rightFootCenterX)) /
      2 /
      bodyScale);

  // Joelhos não entram na contagem de saltos (a subida do corpo é medida pelos
  // ombros em relação à postura em pé), então não exigimos a visibilidade
  // deles aqui.
  const essentialVisible =
    visibility(leftHip) > 0.35 &&
    visibility(rightHip) > 0.35 &&
    visibility(leftAnkle) > 0.28 &&
    visibility(rightAnkle) > 0.28;

  let framing: FramingStatus = 'good';
  if (!headVisible || !upperVisible || !legsVisible || !feetVisible) {
    framing = 'partial';
  } else if (bodyHeight > 0.9 || nose.y < 0.025) {
    // "Perto demais" só quando o corpo realmente ocupa o quadro todo ou o
    // rosto encosta no topo. Os pés encostando na borda inferior (footY perto
    // de 1) são normais em vídeos verticais e não significam corpo cortado.
    framing = 'too-close';
  } else if (bodyHeight < 0.27) {
    framing = 'too-far';
  }

  const fullBodyVisible =
    headVisible && upperVisible && legsVisible && feetVisible && framing === 'good';

  let hipVelocity = 0;
  let footVelocity = 0;
  let horizontalVelocity = 0;
  if (previous && now > previous.timestamp) {
    const dtSec = (now - previous.timestamp) / 1000;
    hipVelocity = (hipMid.y - previous.hipY) / bodyScale / dtSec;
    footVelocity = (footY - previous.footY) / bodyScale / dtSec;
    horizontalVelocity = (hipMid.x - previous.centerX) / bodyScale / dtSec;
  }

  const shoulderTilt = Math.abs(rightShoulder.y - leftShoulder.y) / bodyScale;
  const torsoDx = hipMid.x - shoulderMid.x;
  const torsoDy = Math.max(0.001, hipMid.y - shoulderMid.y);
  const torsoAngle = (Math.atan2(torsoDx, torsoDy) * 180) / Math.PI;

  return {
    timestamp: now,
    hipY: hipMid.y,
    shoulderY: shoulderMid.y,
    ankleY: ankleMid.y,
    footY,
    leftFootY,
    rightFootY,
    bodyScale,
    bodyHeight,
    hipLift: 0,
    footClearance: 0,
    legSpread,
    shoulderWidth,
    hipWidth,
    ankleSpread,
    kneeAngle,
    hipVelocity,
    footVelocity,
    horizontalVelocity,
    confidence,
    fullBodyVisible,
    feetVisible,
    headVisible,
    essentialVisible,
    framing,
    brightness,
    shoulderTilt,
    centerX: hipMid.x,
    torsoAngle,
  };
}

export function computeHandPresence(hands: HandObservation[]): number {
  if (hands.length === 0) return 0;
  const total = hands.reduce((sum, hand) => sum + clamp(hand.score, 0, 1), 0);
  return clamp(total / 2, 0, 1);
}

/**
 * Amostra a luminância média do frame em baixa resolução, sem custo relevante.
 */
export class BrightnessSampler {
  private canvas: HTMLCanvasElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private lastAt = 0;
  private lastValue = 0.5;

  sample(video: HTMLVideoElement, now: number, intervalMs = 300): number {
    if (now - this.lastAt < intervalMs) return this.lastValue;
    if (video.readyState < 2 || video.videoWidth === 0) return this.lastValue;
    this.lastAt = now;

    try {
      if (!this.canvas) {
        this.canvas = document.createElement('canvas');
        this.canvas.width = 48;
        this.canvas.height = 36;
        this.context = this.canvas.getContext('2d', { willReadFrequently: true });
      }
      if (!this.context || !this.canvas) return this.lastValue;

      this.context.drawImage(video, 0, 0, this.canvas.width, this.canvas.height);
      const data = this.context.getImageData(
        0,
        0,
        this.canvas.width,
        this.canvas.height,
      ).data;
      let sum = 0;
      let count = 0;
      for (let i = 0; i < data.length; i += 16) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        count += 1;
      }
      this.lastValue = count > 0 ? clamp(sum / count / 255, 0, 1) : this.lastValue;
    } catch {
      // Vídeo protegido ou contexto perdido: mantém o último valor.
    }

    return this.lastValue;
  }

  getValue(): number {
    return this.lastValue;
  }
}
