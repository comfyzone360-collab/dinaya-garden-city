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

export interface PersistedStore {
  residents: Resident[];
  duesPayments: DuesPayment[];
  transactions: CashTransaction[];
  auditLogs: AuditLogEntry[];
  settings: CommunitySettings;
  spreadsheet: SpreadsheetConfig | null;
}

export function createDefaultStoreFromResidents(residents: Resident[]): PersistedStore {
  const now = new Date().toISOString();
  return {
    residents,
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

export function normalizeLoadedStore(
  parsed: Partial<PersistedStore>,
  fallbackResidents: Resident[],
): PersistedStore {
  const fallback = createDefaultStoreFromResidents(fallbackResidents);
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

  return {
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

export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxywHtl7vMsQgbMeq9AtINDT2v9Un35rDdwIww8YuacINas83secKg6CwLpxIQOEzvS/exec';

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
          appsScriptUrl: store.spreadsheet.appsScriptUrl ?? DEFAULT_APPS_SCRIPT_URL,
        }
      : {
          connected: false,
          spreadsheetId: '',
          spreadsheetUrl: '',
          title: '',
          lastSyncedAt: '',
          linkedByEmail: '',
          appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
        },
    isPengurus,
    pengurusEmail,
  };
}
