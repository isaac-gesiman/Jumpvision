import type {
  RecognitionState,
  TrackingQuality,
  WorkoutState,
} from '../types';

export const RECOGNITION_LABELS: Record<RecognitionState, string> = {
  JUMPING: 'Salto confirmado',
  PREPARING: 'Preparando',
  AIRBORNE: 'No ar',
  LANDING: 'Aterrissando',
  STANDING: 'Em pé',
  RESTING: 'Descanso',
  INSUFFICIENT_ROPE_EVIDENCE: 'Evidência de corda insuficiente',
  POSSIBLE_ERROR: 'Movimento inconsistente',
  IRREGULAR_MOVEMENT: 'Ritmo irregular',
  OUT_OF_FRAME: 'Fora do enquadramento',
};

export const WORKOUT_STATE_LABELS: Record<WorkoutState, string> = {
  IDLE: 'Aguardando',
  READY: 'Pronto',
  ACTIVE: 'Ativo',
  RESTING: 'Descanso',
  ERROR: 'Câmera indisponível',
  TRACKING_LOST: 'Rastreamento perdido',
  MANUAL_PAUSE: 'Pausado',
  FINISHED: 'Encerrado',
};

export const TRACKING_LABELS: Record<TrackingQuality, string> = {
  good: 'Ótimo',
  fair: 'Razoável',
  poor: 'Fraco',
  lost: 'Perdido',
};

export type StatusTone = 'lime' | 'cyan' | 'amber' | 'red' | 'neutral';

export function toneForWorkoutState(state: WorkoutState): StatusTone {
  switch (state) {
    case 'ACTIVE':
      return 'lime';
    case 'READY':
      return 'cyan';
    case 'RESTING':
      return 'cyan';
    case 'TRACKING_LOST':
    case 'ERROR':
      return 'red';
    case 'MANUAL_PAUSE':
      return 'amber';
    default:
      return 'neutral';
  }
}

export function toneForRecognition(state: RecognitionState): StatusTone {
  switch (state) {
    case 'JUMPING':
      return 'lime';
    case 'AIRBORNE':
    case 'LANDING':
      return 'cyan';
    case 'POSSIBLE_ERROR':
    case 'IRREGULAR_MOVEMENT':
    case 'INSUFFICIENT_ROPE_EVIDENCE':
      return 'amber';
    case 'OUT_OF_FRAME':
      return 'red';
    default:
      return 'neutral';
  }
}

export const TONE_CLASSES: Record<StatusTone, string> = {
  lime: 'border-lime/30 bg-lime/10 text-lime',
  cyan: 'border-electric/25 bg-electric/10 text-electric',
  amber: 'border-amber-300/25 bg-amber-300/10 text-amber-100',
  red: 'border-red-400/25 bg-red-500/10 text-red-200',
  neutral: 'border-white/10 bg-white/[0.05] text-mist',
};

export const TONE_DOT: Record<StatusTone, string> = {
  lime: 'bg-lime',
  cyan: 'bg-electric',
  amber: 'bg-amber-300',
  red: 'bg-red-400',
  neutral: 'bg-mist/60',
};

export function calibrationQualityLabel(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return 'Não capturada';
  if (value >= 0.8) return 'Excelente';
  if (value >= 0.65) return 'Boa';
  if (value >= 0.45) return 'Regular';
  return 'Baixa';
}
