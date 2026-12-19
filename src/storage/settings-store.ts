import type { AppSettings } from '../types';
import { prefersReducedMotion } from '../utils/platform';

const SETTINGS_KEY = 'jumpvision.v1.settings';
const listeners = new Set<() => void>();

export function defaultSettings(): AppSettings {
  return {
    skeletonVisible: true,
    mirrorFrontCamera: true,
    cameraFacing: 'user',
    cameraQuality: 'performance',
    analysisFps: 30,
    handTracking: false,
    haptics: true,
    showTechnicalDetails: false,
    openCvMotion: false,
    cameraConsentAt: null,
    reducedMotion: prefersReducedMotion(),
  };
}

export function sanitizeSettings(input: Partial<AppSettings>): AppSettings {
  const defaults = defaultSettings();
  const fps =
    input.analysisFps === 12 ||
    input.analysisFps === 18 ||
    input.analysisFps === 24 ||
    input.analysisFps === 30
      ? input.analysisFps
      : defaults.analysisFps;
  const quality =
    input.cameraQuality === 'auto' ||
    input.cameraQuality === 'balanced' ||
    input.cameraQuality === 'performance'
      ? input.cameraQuality
      : defaults.cameraQuality;
  return {
    skeletonVisible:
      typeof input.skeletonVisible === 'boolean'
        ? input.skeletonVisible
        : defaults.skeletonVisible,
    mirrorFrontCamera:
      typeof input.mirrorFrontCamera === 'boolean'
        ? input.mirrorFrontCamera
        : defaults.mirrorFrontCamera,
    cameraFacing:
      input.cameraFacing === 'environment' ? 'environment' : 'user',
    cameraQuality: quality,
    analysisFps: fps,
    handTracking:
      typeof input.handTracking === 'boolean'
        ? input.handTracking
        : defaults.handTracking,
    haptics: typeof input.haptics === 'boolean' ? input.haptics : true,
    showTechnicalDetails:
      typeof input.showTechnicalDetails === 'boolean'
        ? input.showTechnicalDetails
        : false,
    openCvMotion:
      typeof input.openCvMotion === 'boolean' ? input.openCvMotion : false,
    cameraConsentAt:
      typeof input.cameraConsentAt === 'string' ? input.cameraConsentAt : null,
    reducedMotion:
      typeof input.reducedMotion === 'boolean'
        ? input.reducedMotion
        : defaults.reducedMotion,
  };
}

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadSettings(): AppSettings {
  const storage = safeStorage();
  if (!storage) return defaultSettings();
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return defaultSettings();
    return sanitizeSettings(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return defaultSettings();
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const sanitized = sanitizeSettings(settings);
  try {
    safeStorage()?.setItem(SETTINGS_KEY, JSON.stringify(sanitized));
  } catch {
    // Mantém estado em memória.
  }
  notify();
  return sanitized;
}

export function resetSettings(): AppSettings {
  const defaults = defaultSettings();
  try {
    safeStorage()?.removeItem(SETTINGS_KEY);
  } catch {
    // Ignora.
  }
  notify();
  return defaults;
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === SETTINGS_KEY) notify();
  });
}
