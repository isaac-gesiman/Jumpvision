import { openDB } from 'idb';
import type { TrainingSample } from './sequence-features';

const DB_NAME = 'jumpvision-ml';
const STORE = 'sequence-samples';

interface MlDB {
  'sequence-samples': {
    key: string;
    value: TrainingSample;
  };
}

let dbPromise: Promise<import('idb').IDBPDatabase<MlDB>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<MlDB>(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

/**
 * Armazena sequências reais rotuladas para treinamento futuro do modelo
 * temporal. Nenhuma sequência é coletada automaticamente pelo app.
 */
export const sequenceDataset = {
  async add(sample: TrainingSample): Promise<void> {
    const db = await getDb();
    await db.put(STORE, sample);
  },
  async list(): Promise<TrainingSample[]> {
    const db = await getDb();
    return db.getAll(STORE);
  },
  async count(): Promise<number> {
    const db = await getDb();
    return db.count(STORE);
  },
  async clear(): Promise<void> {
    const db = await getDb();
    await db.clear(STORE);
  },
};
