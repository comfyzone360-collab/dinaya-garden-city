import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  KAS_KELUAR_CATEGORIES,
  KAS_MASUK_CATEGORIES,
  type AuditAction,
  type AuditEntity,
  type AuditLogEntry,
  type CashTransaction,
  type CommunitySettings,
  type DuesPayment,
  type PublicAppState,
  type Resident,
  type SpreadsheetConfig,
} from '../src/types.ts';
import { loadResidentsFromCsv } from './csvLoader.ts';

export interface PersistedStore {
  residents: Resident[];
  duesPayments: DuesPayment[];
  transactions: CashTransaction[];
  auditLogs: AuditLogEntry[];
  settings: CommunitySettings;
  spreadsheet: SpreadsheetConfig | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'dinaya-store.json');

function createDefaultStore(): PersistedStore {
  const now = new Date().toISOString();
  return {
    residents: loadResidentsFromCsv(),
    duesPayments: [],
    transactions: [],
    auditLogs: [],
    settings: {
      communityName: 'Dinaya Garden City',
      monthlyDuesAmount: 150000,
      treasurerName: 'Bendahara Paguyuban',
      bankInfo: '',
      kasMasukCategories: [...KAS_MASUK_CATEGORIES],
      kasKeluarCategories: [...KAS_KELUAR_CATEGORIES],
      updatedAt: now,
    },
    spreadsheet: null,
  };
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
      const fallback = createDefaultStore();
      const mergedSettings: CommunitySettings = parsed.settings
        ? {
            ...fallback.settings,
            ...parsed.settings,
            kasMasukCategories:
              Array.isArray(parsed.settings.kasMasukCategories) &&
              parsed.settings.kasMasukCategories.length > 0
                ? parsed.settings.kasMasukCategories
                : fallback.settings.kasMasukCategories,
            kasKeluarCategories:
              Array.isArray(parsed.settings.kasKeluarCategories) &&
              parsed.settings.kasKeluarCategories.length > 0
                ? parsed.settings.kasKeluarCategories
                : fallback.settings.kasKeluarCategories,
          }
        : fallback.settings;
      cachedStore = {
        residents:
          Array.isArray(parsed.residents) && parsed.residents.length > 0
            ? parsed.residents
            : fallback.residents,
        duesPayments: Array.isArray(parsed.duesPayments) ? parsed.duesPayments : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        settings: mergedSettings,
        spreadsheet: parsed.spreadsheet ?? null,
      };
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

export function appendAuditLog(
  store: PersistedStore,
  input: {
    actorEmail: string;
    entity: AuditEntity;
    action: AuditAction;
    targetId: string;
    summary: string;
    details?: string;
  },
): AuditLogEntry {
  const entry: AuditLogEntry = {
    id: `LOG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    actorEmail: input.actorEmail,
    entity: input.entity,
    action: input.action,
    targetId: input.targetId,
    summary: input.summary,
    details: input.details ?? '',
  };
  store.auditLogs.unshift(entry);
  if (store.auditLogs.length > 1000) {
    store.auditLogs = store.auditLogs.slice(0, 1000);
  }
  return entry;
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

export function toClientState(
  store: PersistedStore,
  isPengurus: boolean,
  pengurusEmail: string | null,
): PublicAppState {
  const sanitizedResidents: Resident[] = store.residents.map((r) =>
    isPengurus
      ? r
      : {
          ...r,
          noHp: '',
          noHpPasangan: '',
          noHpPengontrak: '',
        },
  );

  return {
    residents: sanitizedResidents,
    duesPayments: store.duesPayments,
    transactions: store.transactions,
    auditLogs: isPengurus ? store.auditLogs : [],
    settings: store.settings,
    spreadsheet: store.spreadsheet
      ? {
          connected: true,
          spreadsheetId: store.spreadsheet.spreadsheetId,
          spreadsheetUrl: store.spreadsheet.spreadsheetUrl,
          title: store.spreadsheet.title,
          lastSyncedAt: store.spreadsheet.lastSyncedAt,
          linkedByEmail: store.spreadsheet.linkedByEmail,
        }
      : {
          connected: false,
          spreadsheetId: '',
          spreadsheetUrl: '',
          title: '',
          lastSyncedAt: '',
          linkedByEmail: '',
        },
    isPengurus,
    pengurusEmail,
  };
}
