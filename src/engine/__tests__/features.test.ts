import { describe, expect, it } from 'vitest';
import type { NormalizedLandmark } from '../../types';
import { computeBodyFeatures } from '../../vision/features';

function makePose(
  ankleOffset: number,
  footOffset: number,
  footY = 0.88,
): NormalizedLandmark[] {
  const landmarks: NormalizedLandmark[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.95,
  }));
  const set = (index: number, x: number, y: number) => {
    landmarks[index] = { x, y, z: 0, visibility: 0.95 };
  };

  set(0, 0.5, 0.1); // nariz
  set(11, 0.44, 0.3); // ombro esquerdo
  set(12, 0.56, 0.3); // ombro direito
  set(23, 0.45, 0.5); // quadril esquerdo
  set(24, 0.55, 0.5); // quadril direito
  set(25, 0.5 - ankleOffset, 0.68); // joelho esquerdo
  set(26, 0.5 + ankleOffset, 0.68); // joelho direito
  set(27, 0.5 - ankleOffset, 0.8); // tornozelo esquerdo
  set(28, 0.5 + ankleOffset, 0.8); // tornozelo direito
  set(29, 0.5 - footOffset, footY - 0.02); // calcanhar esquerdo
  set(30, 0.5 + footOffset, footY - 0.02); // calcanhar direito
  set(31, 0.5 - footOffset, footY); // pé esquerdo
  set(32, 0.5 + footOffset, footY); // pé direito
  return landmarks;
}

describe('computeBodyFeatures — abertura das pernas', () => {
  it('mede a distância lateral entre os pés normalizada pelo tronco', () => {
    const closed = computeBodyFeatures(makePose(0.03, 0.03), 0, 0.6, null);
    const open = computeBodyFeatures(makePose(0.15, 0.16), 100, 0.6, null);

    expect(closed).not.toBeNull();
    expect(open).not.toBeNull();
    // Pés juntos: ~0,3 escala de tronco; abertos: ~1,55.
    expect(closed!.legSpread).toBeCloseTo(0.3, 2);
    expect(open!.legSpread).toBeCloseTo(1.55, 2);
    expect(open!.legSpread! - closed!.legSpread!).toBeGreaterThan(1);
  });

  it('não marca "perto demais" só porque os pés encostam na borda inferior do quadro', () => {
    // Em vídeo vertical é comum o pouso com as pernas abertas encostar os pés
    // no rodapé do quadro. Isso não é corpo cortado por proximidade e não pode
    // descartar o salto no frame da confirmação.
    const nearBottom = computeBodyFeatures(makePose(0.03, 0.03, 0.992), 0, 0.6, null);
    expect(nearBottom).not.toBeNull();
    expect(nearBottom!.feetVisible).toBe(true);
    expect(nearBottom!.framing).toBe('good');
    expect(nearBottom!.fullBodyVisible).toBe(true);
  });
});
