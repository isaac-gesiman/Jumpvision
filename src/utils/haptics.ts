import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { isNativePlatform } from './platform';

/**
 * Feedback tátil curto para saltos confirmados e ações de interface.
 * Em Android nativo usa o plugin Capacitor Haptics; no navegador usa
 * navigator.vibrate quando disponível. Falhas são silenciosas.
 */
export async function tapFeedback(
  strength: 'light' | 'medium' | 'heavy' = 'light',
): Promise<void> {
  try {
    if (isNativePlatform()) {
      const style =
        strength === 'heavy'
          ? ImpactStyle.Heavy
          : strength === 'medium'
            ? ImpactStyle.Medium
            : ImpactStyle.Light;
      await Haptics.impact({ style });
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(strength === 'light' ? 10 : strength === 'medium' ? 18 : 28);
    }
  } catch {
    // Dispositivo sem suporte ou permissão de vibração.
  }
}
