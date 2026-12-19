import type { ExerciseMode } from '../../types';
import {
  SEQUENCE_FEATURES,
  SEQUENCE_LENGTH,
  type TrainingSample,
} from './sequence-features';

const META_KEY = 'jumpvision.v1.temporalModelMeta';
const MODEL_STORAGE_KEY = 'indexeddb://jumpvision-temporal-v1';

export interface TemporalModelMetadata {
  version: 1;
  mode: ExerciseMode | 'mixed';
  inputLength: number;
  features: number;
  trainedAt: string;
  samples: number;
  validationAccuracy: number;
  labels: ['invalid', 'valid'];
}

export type TemporalModelStatus = 'not-trained' | 'available' | 'error';

export interface TemporalModelInfo {
  status: TemporalModelStatus;
  metadata: TemporalModelMetadata | null;
  error?: string;
}

export function getTemporalModelInfo(): TemporalModelInfo {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return { status: 'not-trained', metadata: null };
    const metadata = JSON.parse(raw) as TemporalModelMetadata;
    if (
      metadata.version !== 1 ||
      metadata.inputLength !== SEQUENCE_LENGTH ||
      metadata.features !== SEQUENCE_FEATURES
    ) {
      return { status: 'not-trained', metadata: null };
    }
    return { status: 'available', metadata };
  } catch {
    return { status: 'error', metadata: null, error: 'Metadados inválidos.' };
  }
}

/**
 * Classificador temporal opcional com TensorFlow.js.
 *
 * IMPORTANTE: nenhum peso treinado é embutido no aplicativo. O modelo só é
 * carregado se existir em IndexedDB, após treinamento com sequências reais
 * rotuladas como válidas/inválidas. Enquanto não houver modelo validado, a
 * contagem usa exclusivamente o motor biomecânico determinístico.
 */
export class TfjsTemporalClassifier {
  private model: import('@tensorflow/tfjs').LayersModel | null = null;
  private readonly mode: ExerciseMode | 'mixed';

  constructor(mode: ExerciseMode | 'mixed' = 'mixed') {
    this.mode = mode;
  }

  isLoaded(): boolean {
    return this.model !== null;
  }

  async load(): Promise<boolean> {
    const tf = await import('@tensorflow/tfjs');
    try {
      this.model = await tf.loadLayersModel(MODEL_STORAGE_KEY);
      return true;
    } catch {
      this.model = null;
      return false;
    }
  }

  async predict(sequence: number[][]): Promise<number | null> {
    if (!this.model) return null;
    const tf = await import('@tensorflow/tfjs');
    if (sequence.length !== SEQUENCE_LENGTH) return null;
    const input = tf.tensor3d([sequence], [1, SEQUENCE_LENGTH, SEQUENCE_FEATURES]);
    try {
      const output = this.model.predict(input);
      const tensor = Array.isArray(output) ? output[0] : output;
      const values = await tensor.data();
      return typeof values[0] === 'number' ? values[0] : null;
    } finally {
      input.dispose();
    }
  }

  /**
   * Treina um modelo binário (válido x inválido) a partir de amostras reais.
   * Exige no mínimo 20 amostras de cada classe. Não é chamado automaticamente.
   */
  async train(samples: TrainingSample[], epochs = 30): Promise<TemporalModelMetadata> {
    const valid = samples.filter((sample) => sample.label === 'valid');
    const invalid = samples.filter((sample) => sample.label === 'invalid');
    if (valid.length < 20 || invalid.length < 20) {
      throw new Error(
        'São necessárias pelo menos 20 sequências válidas e 20 inválidas para treinar.',
      );
    }

    const tf = await import('@tensorflow/tfjs');
    const mode: ExerciseMode | 'mixed' =
      valid.every((sample) => sample.mode === valid[0].mode) &&
      invalid.every((sample) => sample.mode === valid[0].mode)
        ? valid[0].mode
        : 'mixed';

    const xs = [...valid, ...invalid]
      .filter(
        (sample) =>
          sample.frames.length === SEQUENCE_LENGTH &&
          sample.frames.every((frame) => frame.length === SEQUENCE_FEATURES),
      )
      .sort(() => Math.random() - 0.5);
    const ys = xs.map((sample) => (sample.label === 'valid' ? 1 : 0));
    if (xs.length < 40) {
      throw new Error('Amostras insuficientes após validação de formato.');
    }

    const input = tf.tensor3d(xs.map((sample) => sample.frames), [
      xs.length,
      SEQUENCE_LENGTH,
      SEQUENCE_FEATURES,
    ]);
    const labels = tf.tensor2d(ys, [ys.length, 1]);

    const model = tf.sequential();
    model.add(
      tf.layers.gru({
        units: 16,
        inputShape: [SEQUENCE_LENGTH, SEQUENCE_FEATURES],
        returnSequences: false,
      }),
    );
    model.add(tf.layers.dropout({ rate: 0.1 }));
    model.add(tf.layers.dense({ units: 12, activation: 'relu' }));
    model.add(tf.layers.dense({ units: 1, activation: 'sigmoid' }));
    model.compile({
      optimizer: tf.train.adam(0.003),
      loss: 'binaryCrossentropy',
      metrics: ['accuracy'],
    });

    const validationSplit = xs.length >= 60 ? 0.2 : 0.15;
    const history = await model.fit(input, labels, {
      epochs,
      batchSize: 16,
      validationSplit,
      shuffle: true,
      verbose: 0,
    });

    input.dispose();
    labels.dispose();

    const accuracyValues = history.history.val_accuracy ?? history.history.accuracy;
    const lastAccuracy =
      accuracyValues && accuracyValues.length > 0
        ? Number(accuracyValues[accuracyValues.length - 1])
        : 0;

    await model.save(MODEL_STORAGE_KEY);
    this.model = model;

    const metadata: TemporalModelMetadata = {
      version: 1,
      mode,
      inputLength: SEQUENCE_LENGTH,
      features: SEQUENCE_FEATURES,
      trainedAt: new Date().toISOString(),
      samples: xs.length,
      validationAccuracy: Number.isFinite(lastAccuracy) ? lastAccuracy : 0,
      labels: ['invalid', 'valid'],
    };
    localStorage.setItem(META_KEY, JSON.stringify(metadata));
    return metadata;
  }

  dispose(): void {
    this.model?.dispose();
    this.model = null;
  }
}

export const TEMPORAL_MODEL_STORAGE_KEY = MODEL_STORAGE_KEY;
