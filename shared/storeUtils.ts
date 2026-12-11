import {
  KAS_KELUAR_CATEGORIES,
  KAS_MASUK_CATEGORIES,
  type AdminUserRecord,
  type AuditAction,
  type AuditEntity,
  type AuditLogEntry,
  type CashTransaction,
  type CommunitySettings,
  type DuesPayment,
  type PublicAppState,
  type Resident,
  type SpreadsheetConfig,
  type UserRole,
} from '../src/types.ts';

export interface PersistedStore {
  residents: Resident[];
  duesPayments: DuesPayment[];
  transactions: CashTransaction[];
  auditLogs: AuditLogEntry[];
  settings: CommunitySettings;
  spreadsheet: SpreadsheetConfig | null;
  adminUsers?: AdminUserRecord[];
}

export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxywHtl7vMsQgbMeq9AtINDT2v9Un35rDdwIww8YuacINas83secKg6CwLpxIQOEzvS/exec';

export const DEFAULT_SPREADSHEET_ID = '1f2bId9QJxifrt0miJdxwsKUbxe3SFaG5ZM7xK9VePkQ';
export const DEFAULT_SPREADSHEET_URL =
  'https://docs.google.com/spreadsheets/d/1f2bId9QJxifrt0miJdxwsKUbxe3SFaG5ZM7xK9VePkQ/edit';
export const DEFAULT_OWNER_EMAIL = 'comfyzone360@gmail.com';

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
    spreadsheet: {
      spreadsheetId: DEFAULT_SPREADSHEET_ID,
      spreadsheetUrl: DEFAULT_SPREADSHEET_URL,
      title: 'Database Kas Dinaya Garden City',
      linkedByEmail: DEFAULT_OWNER_EMAIL,
      allowedEmails: [DEFAULT_OWNER_EMAIL],
      lastSyncedAt: '',
      appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
    },
    adminUsers: [],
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

  const spreadsheet = parsed.spreadsheet
    ? {
        ...parsed.spreadsheet,
        appsScriptUrl: parsed.spreadsheet.appsScriptUrl ?? DEFAULT_APPS_SCRIPT_URL,
      }
    : fallback.spreadsheet;

  const adminUsers: AdminUserRecord[] = Array.isArray(parsed.adminUsers)
    ? parsed.adminUsers
        .filter(
          (u): u is AdminUserRecord =>
            Boolean(u) &&
            typeof u.username === 'string' &&
            typeof u.passwordHash === 'string' &&
            typeof u.salt === 'string',
        )
        .map((u) => ({
          ...u,
          role: u.role === 'pengurus' ? 'pengurus' : 'admin',
        }))
    : [];

  return {
    residents:
      Array.isArray(parsed.residents) && parsed.residents.length > 0
        ? parsed.residents
        : fallback.residents,
    duesPayments: Array.isArray(parsed.duesPayments) ? parsed.duesPayments : [],
    transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
    settings: mergedSettings,
    spreadsheet,
    adminUsers,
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

export function toClientState(
  store: PersistedStore,
  isPengurus: boolean,
  pengurusEmail: string | null,
  pengurusRole: UserRole | null = null,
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

  const sanitizedAuditLogs = isPengurus
    ? store.auditLogs.filter((log) => log.entity !== 'spreadsheet')
    : [];

  return {
    residents: sanitizedResidents,
    duesPayments: store.duesPayments,
    transactions: store.transactions,
    auditLogs: sanitizedAuditLogs,
    settings: store.settings,
    spreadsheet: {
      connected: Boolean(store.spreadsheet),
      spreadsheetId: '',
      spreadsheetUrl: '',
      title: '',
      lastSyncedAt: store.spreadsheet?.lastSyncedAt ?? '',
      linkedByEmail: '',
      lastSyncError: '',
    },
    isPengurus,
    pengurusEmail,
    pengurusRole: isPengurus ? (pengurusRole ?? 'admin') : null,
  };
}
