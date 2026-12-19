export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
  presence?: number;
}

export interface WorldLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface PoseObservation {
  timestamp: number;
  landmarks: NormalizedLandmark[];
  worldLandmarks: WorldLandmark[];
}

export interface HandObservation {
  timestamp: number;
  landmarks: NormalizedLandmark[];
  handedness: 'left' | 'right' | 'unknown';
  score: number;
}

export type FramingStatus = 'good' | 'partial' | 'too-close' | 'too-far';

export interface BodyFeatures {
  timestamp: number;
  hipY: number;
  shoulderY: number;
  ankleY: number;
  footY: number;
  leftFootY: number;
  rightFootY: number;
  bodyScale: number;
  bodyHeight: number;
  hipLift: number;
  footClearance: number;
  /**
   * Abertura lateral dos pés normalizada pela escala do tronco. Serve para
   * reconhecer o movimento de abrir/fechar as pernas no Polichinelo.
   */
  legSpread?: number;
  /** Largura entre os ombros normalizada pela escala do tronco. */
  shoulderWidth?: number;
  /** Largura entre os quadris normalizada pela escala do tronco. */
  hipWidth?: number;
  /** Distância horizontal entre os tornozelos normalizada pela escala do tronco. */
  ankleSpread?: number;
  kneeAngle: number;
  hipVelocity: number;
  footVelocity: number;
  horizontalVelocity: number;
  confidence: number;
  fullBodyVisible: boolean;
  feetVisible: boolean;
  headVisible: boolean;
  /**
   * Quadril e tornozelos visíveis. É o mínimo de corpo para continuar
   * rastreando (os joelhos não são usados). Continua verdadeiro mesmo se
   * pés/cabeça perderem visibilidade por alguns frames durante movimentos
   * rápidos ou na borda do quadro.
   */
  essentialVisible?: boolean;
  framing: FramingStatus;
  brightness: number;
  shoulderTilt: number;
  centerX: number;
  torsoAngle: number;
}

export interface ArmFeatures {
  timestamp: number;
  activity: number;
  circularity: number;
  /** Abertura lateral dos braços (mãos afastando/aproximando do tronco). */
  opening: number;
  symmetry: number;
  handPresence: number;
  score: number;
  peakScore: number;
  leftAmplitude: number;
  rightAmplitude: number;
  directionConsistency: number;
  windowMs: number;
  /**
   * Elevação vertical dos punhos em relação ao centro dos ombros,
   * normalizada pela escala do tronco (> 0 significa punhos acima dos ombros).
   */
  elevation?: number;
  /** Maior elevação vertical observada na janela recente. */
  peakElevation?: number;
  /** Abertura horizontal instantânea entre os punhos normalizada pela escala do tronco. */
  wristSpread?: number;
  /** Verdadeiro quando os braços estão elevados na linha ou acima dos ombros. */
  armsOverhead?: boolean;
  /** Verdadeiro quando os braços estão abaixados próximos ao tronco/quadris. */
  armsDown?: boolean;
}

export interface LegFeatures {
  timestamp: number;
  /** Abertura atual entre os pés (suavizada), normalizada pela escala do tronco. */
  spread: number;
  /** Amplitude de variação da abertura na janela recente. */
  range: number;
  /** Menor e maior abertura observadas na janela recente. */
  min: number;
  max: number;
  /**
   * Posição da abertura atual dentro da janela (0 = fechada, 1 = aberta).
   * No Polichinelo, ajuda a distinguir a fase aberta da fase fechada do ciclo.
   */
  position: number;
  activity: number;
  /** 0..1: confiança de que houve movimento de abrir/fechar as pernas. */
  score: number;
  windowMs: number;
}

export interface VisionFrame {
  timestamp: number;
  pose: PoseObservation | null;
  hands: HandObservation[];
  body: BodyFeatures | null;
  arm: ArmFeatures | null;
  brightness: number;
  motionRatio: number | null;
  videoWidth: number;
  videoHeight: number;
}

export type VisionEngineStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface VisionEngineState {
  status: VisionEngineStatus;
  error: string | null;
  delegate: 'GPU' | 'CPU' | null;
  poseReady: boolean;
  handsReady: boolean;
  fps: number;
}
