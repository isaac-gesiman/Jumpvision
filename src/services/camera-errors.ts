export type CameraErrorCode =
  | 'permission-denied'
  | 'not-found'
  | 'in-use'
  | 'constraints'
  | 'insecure-context'
  | 'unsupported'
  | 'interrupted'
  | 'aborted'
  | 'unknown';

export class CameraError extends Error {
  readonly code: CameraErrorCode;
  readonly userMessage: string;
  readonly recoverable: boolean;

  constructor(code: CameraErrorCode, userMessage: string, recoverable = true) {
    super(userMessage);
    this.name = 'CameraError';
    this.code = code;
    this.userMessage = userMessage;
    this.recoverable = recoverable;
  }
}

export function mapCameraError(error: unknown): CameraError {
  if (error instanceof CameraError) return error;
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: string }).name)
      : '';

  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return new CameraError(
        'permission-denied',
        'Permissão de câmera negada. Libere o acesso nas configurações do navegador ou do aplicativo e tente novamente.',
      );
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return new CameraError(
        'not-found',
        'Nenhuma câmera foi encontrada neste dispositivo.',
        false,
      );
    case 'NotReadableError':
    case 'TrackStartError':
      return new CameraError(
        'in-use',
        'A câmera está ocupada por outro aplicativo ou não pôde ser iniciada. Feche o outro app e tente novamente.',
      );
    case 'OverconstrainedError':
      return new CameraError(
        'constraints',
        'Esta câmera não suporta a configuração solicitada. Tente a outra câmera.',
      );
    case 'AbortError':
      return new CameraError(
        'aborted',
        'A inicialização da câmera foi interrompida. Tente novamente.',
      );
    default:
      return new CameraError(
        'unknown',
        'Não foi possível acessar a câmera. Verifique o dispositivo e tente novamente.',
      );
  }
}
