import type { BodyFeatures, FramingStatus } from './vision';

export type ExerciseMode = 'jump-rope' | 'shadow-rope';

export type WorkoutState =
  | 'IDLE'
  | 'READY'
  | 'ACTIVE'
  | 'RESTING'
  | 'ERROR'
  | 'TRACKING_LOST'
  | 'MANUAL_PAUSE'
  | 'FINISHED';

export type RecognitionState =
  | 'JUMPING'
  | 'PREPARING'
  | 'AIRBORNE'
  | 'LANDING'
  | 'STANDING'
  | 'RESTING'
  | 'INSUFFICIENT_ROPE_EVIDENCE'
  | 'POSSIBLE_ERROR'
  | 'IRREGULAR_MOVEMENT'
  | 'OUT_OF_FRAME';

export type TrackingQuality = 'good' | 'fair' | 'poor' | 'lost';

export type JumpPhase = 'STANDING' | 'TAKEOFF' | 'AIRBORNE' | 'LANDING' | 'CONFIRMING';

export interface CalibrationBaseline {
  hipY: number;
  /**
   * Altura dos ombros em pé (centro entre os ombros). É a referência de
   * "chão" do tronco: o salto é medido pela subida dos ombros em relação à
   * postura em pé, sem depender dos pés (que podem sair do quadro) nem dos
   * joelhos.
   */
  shoulderY?: number;
  floorY: number;
  bodyScale: number;
  kneeAngle: number;
  capturedAt: number;
  quality: number;
}

export interface ConfirmedJump {
  id: string;
  at: number;
  takeoffAt: number;
  airTimeMs: number;
  peakCoreLift: number;
  peakHipLift: number;
  peakFootClearance: number;
  quality: number;
  armScore: number;
  syncScore: number;
}

export interface JumpCandidate {
  at: number;
  takeoffAt: number;
  airTimeMs: number;
  /** Maior subida dos ombros em relação à postura em pé (em escala de tronco). */
  peakCoreLift: number;
  peakHipLift: number;
  peakFootClearance: number;
  quality: number;
  bodyConfidence: number;
}

export interface ClassificationResult {
  timestamp: number;
  recognitionState: RecognitionState;
  jumpPhase: JumpPhase;
  trackingQuality: TrackingQuality;
  trackingReliable: boolean;
  fullBodyVisible: boolean;
  baselineReady: boolean;
  isAirborne: boolean;
  confirmedJump: ConfirmedJump | null;
  rejectedJump:
    | 'arm-evidence'
    | 'leg-evidence'
    | 'duplicate'
    | 'quality'
    | 'tracking'
    | null;
  cadence: number;
  regularity: number;
  armScore: number;
  syncScore: number;
  amplitudeScore: number;
  quality: number;
  framing: FramingStatus;
  message: string | null;
  body: BodyFeatures | null;
}

export interface SessionSnapshot {
  state: WorkoutState;
  recognitionState: RecognitionState;
  mode: ExerciseMode;
  jumps: number;
  calories: number;
  totalMs: number;
  activeMs: number;
  restMs: number;
  pauseMs: number;
  pauseCount: number;
  restPeriodCount: number;
  cadence: number;
  regularity: number;
  currentStreak: number;
  longestStreak: number;
  trackingQuality: TrackingQuality;
  message: string | null;
  isAirborne: boolean;
  intensity: number;
  met: number;
  weightKg: number;
  baselineReady: boolean;
}

export interface WorkoutRecord {
  schemaVersion: 1;
  id: string;
  mode: ExerciseMode;
  startedAt: string;
  endedAt: string;
  jumps: number;
  calories: number;
  totalMs: number;
  activeMs: number;
  restMs: number;
  pauseMs: number;
  pauseCount: number;
  restPeriodCount: number;
  avgJumpsPerMinute: number;
  peakCadence: number;
  longestStreak: number;
  metEstimate: number;
  intensity: number;
  trackingQuality: number;
  calibrationQuality: number;
  appVersion: string;
}

export interface UserProfile {
  name: string;
  weightKg: number | null;
  age: number | null;
  heightCm: number | null;
  updatedAt: string | null;
}

export type CameraQuality = 'auto' | 'balanced' | 'performance';
export type CameraFacing = 'user' | 'environment';

export interface AppSettings {
  skeletonVisible: boolean;
  mirrorFrontCamera: boolean;
  cameraFacing: CameraFacing;
  cameraQuality: CameraQuality;
  analysisFps: 12 | 18 | 24 | 30;
  handTracking: boolean;
  haptics: boolean;
  showTechnicalDetails: boolean;
  openCvMotion: boolean;
  cameraConsentAt: string | null;
  reducedMotion: boolean;
}

export interface CalorieIntensity {
  cadence: number;
  regularity: number;
  armScore: number;
  amplitudeScore: number;
}

export interface CalorieEstimate {
  met: number;
  kcalPerMinute: number;
  intensity: number;
  metRange: { min: number; max: number };
}

export interface CalibrationState {
  progress: number;
  ready: boolean;
  quality: number;
  issues: string[];
  brightness: number;
  framing: FramingStatus;
  fullBodyVisible: boolean;
  feetVisible: boolean;
  stable: boolean;
  baseline: CalibrationBaseline | null;
}
