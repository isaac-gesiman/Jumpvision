import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ExerciseMode, WorkoutRecord } from '../types';

const DB_NAME = 'jumpvision';
const DB_VERSION = 1;
const STORE = 'workouts';

interface JumpVisionDB extends DBSchema {
  workouts: {
    key: string;
    value: WorkoutRecord;
    indexes: {
      'by-startedAt': string;
      'by-mode': ExerciseMode;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<JumpVisionDB>> | null = null;

function getDb(): Promise<IDBPDatabase<JumpVisionDB>> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB não está disponível neste dispositivo.'));
  }
  if (!dbPromise) {
    dbPromise = openDB<JumpVisionDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('by-startedAt', 'startedAt');
          store.createIndex('by-mode', 'mode');
        }
      },
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function isValidRecord(value: unknown): value is WorkoutRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<WorkoutRecord>;
  return (
    typeof record.id === 'string' &&
    (record.mode === 'jump-rope' || record.mode === 'shadow-rope') &&
    typeof record.startedAt === 'string' &&
    typeof record.jumps === 'number' &&
    typeof record.totalMs === 'number'
  );
}

export const workoutRepository = {
  async save(record: WorkoutRecord): Promise<void> {
    if (!isValidRecord(record)) {
      throw new Error('Registro de treino inválido.');
    }
    const db = await getDb();
    await db.put(STORE, record);
  },

  async list(): Promise<WorkoutRecord[]> {
    const db = await getDb();
    const records = await db.getAllFromIndex(STORE, 'by-startedAt');
    return records.filter(isValidRecord).reverse();
  },

  async get(id: string): Promise<WorkoutRecord | null> {
    const db = await getDb();
    const record = await db.get(STORE, id);
    return record && isValidRecord(record) ? record : null;
  },

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.delete(STORE, id);
  },

  async clear(): Promise<void> {
    const db = await getDb();
    await db.clear(STORE);
  },

  async count(): Promise<number> {
    const db = await getDb();
    return db.count(STORE);
  },
};
