import type { RopeEvidence } from '../../engine/movement-classifier';

/**
 * Contrato para um detector visual complementar de corda (por exemplo, YOLO
 * leve em ONNX Runtime Web). Nenhum modelo é embutido por padrão: sem modelo
 * validado, o provedor permanece "unavailable" e a contagem não é afetada.
 */
export interface RopeEvidenceProvider {
  readonly name: string;
  readonly available: boolean;
  initialize(): Promise<boolean>;
  detect(video: HTMLVideoElement, now: number): RopeEvidence;
  dispose(): void;
}

export class UnavailableRopeDetector implements RopeEvidenceProvider {
  readonly name = 'none';
  readonly available = false;

  async initialize(): Promise<boolean> {
    return false;
  }

  detect(): RopeEvidence {
    return 'unavailable';
  }

  dispose(): void {
    // Nada a liberar.
  }
}
