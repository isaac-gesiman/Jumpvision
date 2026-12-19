import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AppSettings, UserProfile, WorkoutRecord } from '../types';
import {
  EMPTY_PROFILE,
  loadProfile,
  saveProfile,
  subscribeProfile,
} from '../storage/profile-store';
import {
  defaultSettings,
  loadSettings,
  resetSettings,
  saveSettings,
  subscribeSettings,
} from '../storage/settings-store';
import { workoutRepository } from '../storage/workout-repository';

interface ProfileContextValue {
  profile: UserProfile;
  updateProfile: (patch: Partial<UserProfile>) => UserProfile;
}

interface SettingsContextValue {
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => AppSettings;
  resetAllSettings: () => void;
}

interface HistoryContextValue {
  records: WorkoutRecord[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  addRecord: (record: WorkoutRecord) => Promise<void>;
  deleteRecord: (id: string) => Promise<void>;
  clearHistory: () => Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);
const SettingsContext = createContext<SettingsContextValue | null>(null);
const HistoryContext = createContext<HistoryContextValue | null>(null);

export function AppProviders({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile>(() => loadProfile());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [records, setRecords] = useState<WorkoutRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => subscribeProfile(() => setProfile(loadProfile())), []);
  useEffect(() => subscribeSettings(() => setSettings(loadSettings())), []);

  const refresh = useCallback(async () => {
    try {
      const list = await workoutRepository.list();
      setRecords(list);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o histórico local.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const updateProfile = useCallback((patch: Partial<UserProfile>) => {
    const saved = saveProfile({ ...loadProfile(), ...patch });
    setProfile(saved);
    return saved;
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    const saved = saveSettings({ ...loadSettings(), ...patch });
    setSettings(saved);
    return saved;
  }, []);

  const resetAllSettings = useCallback(() => {
    const defaults = resetSettings();
    setSettings(defaults);
  }, []);

  const addRecord = useCallback(async (record: WorkoutRecord) => {
    await workoutRepository.save(record);
    setRecords((current) => {
      const without = current.filter((item) => item.id !== record.id);
      return [record, ...without].sort(
        (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
      );
    });
  }, []);

  const deleteRecord = useCallback(async (id: string) => {
    await workoutRepository.delete(id);
    setRecords((current) => current.filter((item) => item.id !== id));
  }, []);

  const clearHistory = useCallback(async () => {
    await workoutRepository.clear();
    setRecords([]);
  }, []);

  const profileValue = useMemo(
    () => ({ profile, updateProfile }),
    [profile, updateProfile],
  );
  const settingsValue = useMemo(
    () => ({ settings, updateSettings, resetAllSettings }),
    [settings, updateSettings, resetAllSettings],
  );
  const historyValue = useMemo(
    () => ({
      records,
      loading,
      error,
      refresh,
      addRecord,
      deleteRecord,
      clearHistory,
    }),
    [records, loading, error, refresh, addRecord, deleteRecord, clearHistory],
  );

  return (
    <ProfileContext.Provider value={profileValue}>
      <SettingsContext.Provider value={settingsValue}>
        <HistoryContext.Provider value={historyValue}>
          {children}
        </HistoryContext.Provider>
      </SettingsContext.Provider>
    </ProfileContext.Provider>
  );
}

export function useProfile(): ProfileContextValue {
  const value = useContext(ProfileContext);
  if (!value) {
    return { profile: EMPTY_PROFILE, updateProfile: saveProfile };
  }
  return value;
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) {
    return {
      settings: defaultSettings(),
      updateSettings: (patch) => saveSettings({ ...loadSettings(), ...patch }),
      resetAllSettings: () => {
        resetSettings();
      },
    };
  }
  return value;
}

export function useHistory(): HistoryContextValue {
  const value = useContext(HistoryContext);
  if (!value) {
    throw new Error('useHistory precisa estar dentro de AppProviders.');
  }
  return value;
}
