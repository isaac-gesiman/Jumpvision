import type { UserProfile } from '../types';

const PROFILE_KEY = 'jumpvision.v1.profile';
const listeners = new Set<() => void>();

export const EMPTY_PROFILE: UserProfile = {
  name: '',
  weightKg: null,
  age: null,
  heightCm: null,
  updatedAt: null,
};

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    const testKey = '__jv_test__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return window.localStorage;
  } catch {
    return null;
  }
}

function toNumberOrNull(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

export function sanitizeProfile(input: Partial<UserProfile>): UserProfile {
  return {
    name: typeof input.name === 'string' ? input.name.trim().slice(0, 60) : '',
    weightKg: toNumberOrNull(input.weightKg, 20, 400),
    age: toNumberOrNull(input.age, 10, 110),
    heightCm: toNumberOrNull(input.heightCm, 100, 250),
    updatedAt: typeof input.updatedAt === 'string' ? input.updatedAt : null,
  };
}

export function loadProfile(): UserProfile {
  const storage = safeStorage();
  if (!storage) return { ...EMPTY_PROFILE };
  try {
    const raw = storage.getItem(PROFILE_KEY);
    if (!raw) return { ...EMPTY_PROFILE };
    return sanitizeProfile(JSON.parse(raw) as Partial<UserProfile>);
  } catch {
    return { ...EMPTY_PROFILE };
  }
}

export function saveProfile(profile: Partial<UserProfile>): UserProfile {
  const sanitized = sanitizeProfile({
    ...profile,
    updatedAt: new Date().toISOString(),
  });
  const storage = safeStorage();
  try {
    storage?.setItem(PROFILE_KEY, JSON.stringify(sanitized));
  } catch {
    // Armazenamento indisponível: o estado em memória ainda é atualizado.
  }
  notify();
  return sanitized;
}

export function clearProfile(): void {
  try {
    safeStorage()?.removeItem(PROFILE_KEY);
  } catch {
    // Ignora.
  }
  notify();
}

export function subscribeProfile(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === PROFILE_KEY) notify();
  });
}
