import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  appendAuditLog,
  createDefaultStoreFromResidents,
  normalizeLoadedStore,
  toClientState,
  type PersistedStore,
} from '../shared/storeUtils.ts';
import { loadResidentsFromCsv } from './csvLoader.ts';

export { appendAuditLog, toClientState, type PersistedStore };

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'dinaya-store.json');

function createDefaultStore(): PersistedStore {
  return createDefaultStoreFromResidents(loadResidentsFromCsv());
}

let cachedStore: PersistedStore | null = null;

export function getStore(): PersistedStore {
  if (cachedStore) {
    return cachedStore;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      cachedStore = normalizeLoadedStore(parsed, loadResidentsFromCsv());
      return cachedStore;
    } catch {
      cachedStore = createDefaultStore();
      saveStore(cachedStore);
      return cachedStore;
    }
  }

  cachedStore = createDefaultStore();
  saveStore(cachedStore);
  return cachedStore;
}

export function saveStore(store: PersistedStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempPath = path.resolve(DATA_DIR, `dinaya-store.${crypto.randomUUID()}.tmp`);
  if (!tempPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store temp path');
  }
  fs.writeFileSync(tempPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tempPath, STORE_PATH);
  cachedStore = store;
}
