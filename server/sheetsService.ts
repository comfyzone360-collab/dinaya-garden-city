import type {
  AdminUserRecord,
  AuditAction,
  AuditEntity,
  AuditLogEntry,
  CashTransaction,
  CommunitySettings,
  DuesPayment,
  PaymentMethod,
  Resident,
} from '../src/types.ts';
import type { PersistedStore } from '../shared/storeUtils.ts';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const TAB_NAMES = {
  RESIDENTS: 'Data_Warga',
  DUES: 'Iuran_Bulanan',
  KAS_MASUK: 'Kas_Masuk',
  KAS_KELUAR: 'Kas_Keluar',
  SETTINGS: 'Pengaturan',
  HISTORI: 'Histori_Perubahan',
  ADMIN_USERS: 'Akun_Pengurus',
} as const;

const HEADERS = {
  RESIDENTS: [
    'ID',
    'No',
    'Blok',
    'No_Rumah',
    'Nama_Konsumen',
    'No_HP',
    'Nama_Pasangan',
    'No_HP_Pasangan',
    'Bidang_Pekerjaan',
    'Status_Rumah',
    'Nama_Pengontrak',
    'Masa_Kontrak',
    'No_HP_Pengontrak',
    'Aktif',
  ],
  DUES: [
    'ID',
    'ID_Warga',
    'Periode',
    'Nominal',
    'Tanggal_Bayar',
    'Metode',
    'Catatan',
    'Dicatat_Oleh',
    'ID_Transaksi',
    'Dibuat_Pada',
  ],
  KAS_MASUK: [
    'ID',
    'Tanggal',
    'Kategori',
    'Keterangan',
    'Sumber_Warga',
    'Nominal',
    'Metode',
    'ID_Warga',
    'Periode',
    'Dicatat_Oleh',
    'Dibuat_Pada',
  ],
  KAS_KELUAR: [
    'ID',
    'Tanggal',
    'Kategori',
    'Keterangan',
    'Penerima_Vendor',
    'Nominal',
    'Metode',
    'Dicatat_Oleh',
    'Dibuat_Pada',
  ],
  SETTINGS: ['Kunci', 'Nilai'],
  HISTORI: ['ID', 'Waktu', 'Admin', 'Entitas', 'Aksi', 'ID_Target', 'Ringkasan', 'Detail'],
  ADMIN_USERS: ['Username', 'Nama_Tampilan', 'Hash_Password', 'Salt', 'Peran', 'Dibuat_Pada', 'Diperbarui_Pada'],
} as const;

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) return trimmed;
  return null;
}

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    const errText = await res.text();
    let msg = `Google Sheets API error (${res.status})`;
    try {
      const parsed = JSON.parse(errText) as { error?: { message?: string } };
      if (parsed?.error?.message) {
        msg = parsed.error.message;
      }
    } catch {
      // ignore json parse error
    }
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return (await res.json()) as T;
}

function encodeRange(sheetName: string, range = 'A1'): string {
  const escaped = sheetName.replace(/'/g, "''");
  return encodeURIComponent(`'${escaped}'!${range}`);
}

export async function createDinayaSpreadsheet(
  accessToken: string,
  title: string,
  store: PersistedStore,
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  }>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title,
        locale: 'id_ID',
      },
      sheets: [
        { properties: { title: TAB_NAMES.RESIDENTS, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: TAB_NAMES.DUES, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: TAB_NAMES.KAS_MASUK, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: TAB_NAMES.KAS_KELUAR, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: TAB_NAMES.SETTINGS, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: TAB_NAMES.HISTORI, gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: TAB_NAMES.ADMIN_USERS, gridProperties: { frozenRowCount: 1 } } },
      ],
    }),
  });

  await writeAllStoreTabsToSheet(accessToken, created.spreadsheetId, store);

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    title: created.properties?.title || title,
  };
}

interface SpreadsheetMeta {
  spreadsheetId: string;
  spreadsheetUrl: string;
  properties?: { title?: string };
  sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
}

export async function ensureSpreadsheetTabs(
  accessToken: string,
  spreadsheetId: string,
): Promise<SpreadsheetMeta> {
  const meta = await sheetsFetch<SpreadsheetMeta>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    accessToken,
  );

  const existingTitles = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter(Boolean) as string[],
  );

  const requiredTabs = Object.values(TAB_NAMES);
  const missingTabs = requiredTabs.filter((t) => !existingTitles.has(t));

  if (missingTabs.length > 0) {
    await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        requests: missingTabs.map((tabTitle) => ({
          addSheet: {
            properties: {
              title: tabTitle,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        })),
      }),
    });
  }

  verifiedTabSpreadsheetIds.add(spreadsheetId);
  return meta;
}

const verifiedTabSpreadsheetIds = new Set<string>();

async function ensureTabsOnce(accessToken: string, spreadsheetId: string): Promise<void> {
  if (!spreadsheetId || verifiedTabSpreadsheetIds.has(spreadsheetId)) return;
  await ensureSpreadsheetTabs(accessToken, spreadsheetId);
}

function serializeResidents(residents: Resident[]): (string | number | boolean)[][] {
  return [
    [...HEADERS.RESIDENTS],
    ...residents.map((r) => [
      r.id,
      r.no,
      r.blok,
      r.noRumah,
      r.namaKonsumen,
      r.noHp,
      r.namaPasangan,
      r.noHpPasangan,
      r.bidangPekerjaan,
      r.statusRumah,
      r.namaPengontrak,
      r.masaKontrak,
      r.noHpPengontrak,
      r.isActive ? 'YA' : 'TIDAK',
    ]),
  ];
}

function serializeDues(dues: DuesPayment[]): (string | number)[][] {
  return [
    [...HEADERS.DUES],
    ...dues.map((d) => [
      d.id,
      d.residentId,
      d.period,
      d.amount,
      d.paidAt,
      d.method,
      d.note,
      d.recordedBy,
      d.transactionId,
      d.createdAt,
    ]),
  ];
}

function serializeKasMasuk(txs: CashTransaction[]): (string | number)[][] {
  return [
    [...HEADERS.KAS_MASUK],
    ...txs
      .filter((t) => t.type === 'masuk')
      .map((t) => [
        t.id,
        t.date,
        t.category,
        t.description,
        t.counterparty,
        t.amount,
        t.method,
        t.residentId ?? '',
        t.period ?? '',
        t.recordedBy,
        t.createdAt,
      ]),
  ];
}

function serializeKasKeluar(txs: CashTransaction[]): (string | number)[][] {
  return [
    [...HEADERS.KAS_KELUAR],
    ...txs
      .filter((t) => t.type === 'keluar')
      .map((t) => [
        t.id,
        t.date,
        t.category,
        t.description,
        t.counterparty,
        t.amount,
        t.method,
        t.recordedBy,
        t.createdAt,
      ]),
  ];
}

function serializeSettings(settings: CommunitySettings): (string | number)[][] {
  return [
    [...HEADERS.SETTINGS],
    ['communityName', settings.communityName],
    ['monthlyDuesAmount', settings.monthlyDuesAmount],
    ['treasurerName', settings.treasurerName],
    ['bankInfo', settings.bankInfo],
    ['kasMasukCategories', settings.kasMasukCategories.join(' | ')],
    ['kasKeluarCategories', settings.kasKeluarCategories.join(' | ')],
    ['updatedAt', settings.updatedAt],
  ];
}

function serializeAuditLogs(logs: AuditLogEntry[]): (string | number)[][] {
  return [
    [...HEADERS.HISTORI],
    ...logs.map((l) => [
      l.id,
      l.timestamp,
      l.actorEmail,
      l.entity,
      l.action,
      l.targetId,
      l.summary,
      l.details,
    ]),
  ];
}

function serializeAdminUsers(users: AdminUserRecord[] = []): (string | number)[][] {
  return [
    [...HEADERS.ADMIN_USERS],
    ...users.map((u) => [
      u.username.trim().toLowerCase(),
      u.displayName || u.username,
      u.passwordHash,
      u.salt,
      u.role === 'pengurus' ? 'pengurus' : 'admin',
      u.createdAt,
      u.updatedAt,
    ]),
  ];
}

async function clearAndWriteTab(
  accessToken: string,
  spreadsheetId: string,
  tabName: string,
  values: (string | number | boolean)[][],
): Promise<void> {
  const clearRange = encodeRange(tabName, 'A:Z');
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    accessToken,
    { method: 'POST', body: '{}' },
  );

  const writeRange = encodeRange(tabName, 'A1');
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values }),
    },
  );
}

export async function writeAllStoreTabsToSheet(
  accessToken: string,
  spreadsheetId: string,
  store: PersistedStore,
): Promise<void> {
  await Promise.all([
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.RESIDENTS, serializeResidents(store.residents)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.DUES, serializeDues(store.duesPayments)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.KAS_MASUK, serializeKasMasuk(store.transactions)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.KAS_KELUAR, serializeKasKeluar(store.transactions)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.SETTINGS, serializeSettings(store.settings)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.HISTORI, serializeAuditLogs(store.auditLogs)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.ADMIN_USERS, serializeAdminUsers(store.adminUsers ?? [])),
  ]);
}

export async function writeLedgerTabsToSheet(
  accessToken: string,
  spreadsheetId: string,
  store: PersistedStore,
): Promise<void> {
  if (!spreadsheetId) return;
  await ensureTabsOnce(accessToken, spreadsheetId);
  await Promise.all([
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.DUES, serializeDues(store.duesPayments)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.KAS_MASUK, serializeKasMasuk(store.transactions)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.KAS_KELUAR, serializeKasKeluar(store.transactions)),
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.HISTORI, serializeAuditLogs(store.auditLogs)),
  ]);
}

export async function writeResidentsTabToSheet(
  accessToken: string,
  spreadsheetId: string,
  residents: Resident[],
  auditLogs?: AuditLogEntry[],
): Promise<void> {
  if (!spreadsheetId) return;
  await ensureTabsOnce(accessToken, spreadsheetId);
  const tasks: Promise<void>[] = [
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.RESIDENTS, serializeResidents(residents)),
  ];
  if (auditLogs) {
    tasks.push(
      clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.HISTORI, serializeAuditLogs(auditLogs)),
    );
  }
  await Promise.all(tasks);
}

export async function writeSettingsTabToSheet(
  accessToken: string,
  spreadsheetId: string,
  settings: CommunitySettings,
  auditLogs?: AuditLogEntry[],
): Promise<void> {
  if (!spreadsheetId) return;
  await ensureTabsOnce(accessToken, spreadsheetId);
  const tasks: Promise<void>[] = [
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.SETTINGS, serializeSettings(settings)),
  ];
  if (auditLogs) {
    tasks.push(
      clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.HISTORI, serializeAuditLogs(auditLogs)),
    );
  }
  await Promise.all(tasks);
}

export async function writeAuditTabToSheet(
  accessToken: string,
  spreadsheetId: string,
  auditLogs: AuditLogEntry[],
): Promise<void> {
  if (!spreadsheetId) return;
  await ensureTabsOnce(accessToken, spreadsheetId);
  await clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.HISTORI, serializeAuditLogs(auditLogs));
}

export async function writeAdminUsersTabToSheet(
  accessToken: string,
  spreadsheetId: string,
  adminUsers: AdminUserRecord[],
  auditLogs?: AuditLogEntry[],
): Promise<void> {
  if (!spreadsheetId) return;
  await ensureTabsOnce(accessToken, spreadsheetId);
  const tasks: Promise<void>[] = [
    clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.ADMIN_USERS, serializeAdminUsers(adminUsers)),
  ];
  if (auditLogs) {
    tasks.push(
      clearAndWriteTab(accessToken, spreadsheetId, TAB_NAMES.HISTORI, serializeAuditLogs(auditLogs)),
    );
  }
  await Promise.all(tasks);
}

function parseMethod(raw: unknown): PaymentMethod {
  return String(raw ?? '').trim().toLowerCase() === 'tunai' ? 'Tunai' : 'Transfer';
}

function parseNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw ?? '').replace(/[^0-9.-]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export async function readStoreFromSheet(
  accessToken: string,
  spreadsheetId: string,
  fallbackStore: PersistedStore,
): Promise<{
  residents: Resident[];
  duesPayments: DuesPayment[];
  transactions: CashTransaction[];
  auditLogs: AuditLogEntry[];
  adminUsers: AdminUserRecord[];
  settings: CommunitySettings;
  hadExistingData: boolean;
}> {
  const ranges = [
    encodeRange(TAB_NAMES.RESIDENTS, 'A1:N1000'),
    encodeRange(TAB_NAMES.DUES, 'A1:J5000'),
    encodeRange(TAB_NAMES.KAS_MASUK, 'A1:K5000'),
    encodeRange(TAB_NAMES.KAS_KELUAR, 'A1:I5000'),
    encodeRange(TAB_NAMES.SETTINGS, 'A1:B50'),
    encodeRange(TAB_NAMES.HISTORI, 'A1:H2000'),
    encodeRange(TAB_NAMES.ADMIN_USERS, 'A1:G200'),
  ]
    .map((r) => `ranges=${r}`)
    .join('&');

  const res = await sheetsFetch<{
    valueRanges?: Array<{ values?: unknown[][] }>;
  }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchGet?${ranges}`, accessToken);

  const vr = res.valueRanges ?? [];
  const residentRows = vr[0]?.values ?? [];
  const duesRows = vr[1]?.values ?? [];
  const masukRows = vr[2]?.values ?? [];
  const keluarRows = vr[3]?.values ?? [];
  const settingRows = vr[4]?.values ?? [];
  const historiRows = vr[5]?.values ?? [];
  const adminUserRows = vr[6]?.values ?? [];

  const residents: Resident[] = [];
  for (let i = 1; i < residentRows.length; i++) {
    const row = residentRows[i] ?? [];
    const id = String(row[0] ?? '').trim();
    const namaKonsumen = String(row[4] ?? '').trim();
    if (!id || !namaKonsumen) continue;
    residents.push({
      id,
      no: parseNumber(row[1]) || i,
      blok: String(row[2] ?? '').trim().toUpperCase(),
      noRumah: String(row[3] ?? '').trim(),
      namaKonsumen,
      noHp: String(row[5] ?? '').trim(),
      namaPasangan: String(row[6] ?? '').trim(),
      noHpPasangan: String(row[7] ?? '').trim(),
      bidangPekerjaan: String(row[8] ?? '').trim(),
      statusRumah: String(row[9] ?? 'Dihuni Pemilik').trim() || 'Dihuni Pemilik',
      namaPengontrak: String(row[10] ?? '').trim(),
      masaKontrak: String(row[11] ?? '').trim(),
      noHpPengontrak: String(row[12] ?? '').trim(),
      isActive: String(row[13] ?? 'YA').trim().toUpperCase() !== 'TIDAK',
    });
  }

  const duesPayments: DuesPayment[] = [];
  for (let i = 1; i < duesRows.length; i++) {
    const row = duesRows[i] ?? [];
    const id = String(row[0] ?? '').trim();
    const residentId = String(row[1] ?? '').trim();
    const period = String(row[2] ?? '').trim();
    if (!id || !residentId || !period) continue;
    duesPayments.push({
      id,
      residentId,
      period,
      amount: parseNumber(row[3]),
      paidAt: String(row[4] ?? '').trim(),
      method: parseMethod(row[5]),
      note: String(row[6] ?? '').trim(),
      recordedBy: String(row[7] ?? '').trim(),
      transactionId: String(row[8] ?? '').trim(),
      createdAt: String(row[9] ?? '').trim() || new Date().toISOString(),
    });
  }

  const transactions: CashTransaction[] = [];
  for (let i = 1; i < masukRows.length; i++) {
    const row = masukRows[i] ?? [];
    const id = String(row[0] ?? '').trim();
    const date = String(row[1] ?? '').trim();
    if (!id || !date) continue;
    transactions.push({
      id,
      type: 'masuk',
      date,
      category: String(row[2] ?? 'Lain-lain Masuk').trim(),
      description: String(row[3] ?? '').trim(),
      counterparty: String(row[4] ?? '').trim(),
      amount: parseNumber(row[5]),
      method: parseMethod(row[6]),
      residentId: String(row[7] ?? '').trim() || undefined,
      period: String(row[8] ?? '').trim() || undefined,
      recordedBy: String(row[9] ?? '').trim(),
      createdAt: String(row[10] ?? '').trim() || new Date().toISOString(),
    });
  }

  for (let i = 1; i < keluarRows.length; i++) {
    const row = keluarRows[i] ?? [];
    const id = String(row[0] ?? '').trim();
    const date = String(row[1] ?? '').trim();
    if (!id || !date) continue;
    transactions.push({
      id,
      type: 'keluar',
      date,
      category: String(row[2] ?? 'Lain-lain Keluar').trim(),
      description: String(row[3] ?? '').trim(),
      counterparty: String(row[4] ?? '').trim(),
      amount: parseNumber(row[5]),
      method: parseMethod(row[6]),
      recordedBy: String(row[7] ?? '').trim(),
      createdAt: String(row[8] ?? '').trim() || new Date().toISOString(),
    });
  }

  const settingsMap = new Map<string, string>();
  for (let i = 1; i < settingRows.length; i++) {
    const row = settingRows[i] ?? [];
    const k = String(row[0] ?? '').trim();
    const v = String(row[1] ?? '').trim();
    if (k) settingsMap.set(k, v);
  }

  const parseCatList = (raw: string | undefined, fallback: string[]): string[] => {
    if (!raw) return fallback;
    const list = raw
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    return list.length > 0 ? Array.from(new Set(list)).slice(0, 30) : fallback;
  };

  const settings: CommunitySettings = {
    communityName: settingsMap.get('communityName') || fallbackStore.settings.communityName,
    monthlyDuesAmount:
      parseNumber(settingsMap.get('monthlyDuesAmount')) || fallbackStore.settings.monthlyDuesAmount,
    treasurerName: settingsMap.get('treasurerName') || fallbackStore.settings.treasurerName,
    bankInfo: settingsMap.get('bankInfo') ?? fallbackStore.settings.bankInfo,
    kasMasukCategories: parseCatList(
      settingsMap.get('kasMasukCategories'),
      fallbackStore.settings.kasMasukCategories,
    ),
    kasKeluarCategories: parseCatList(
      settingsMap.get('kasKeluarCategories'),
      fallbackStore.settings.kasKeluarCategories,
    ),
    updatedAt: settingsMap.get('updatedAt') || fallbackStore.settings.updatedAt,
  };

  const validEntities = new Set<AuditEntity>([
    'iuran',
    'kas_masuk',
    'kas_keluar',
    'warga',
    'pengaturan',
    'spreadsheet',
  ]);
  const validActions = new Set<AuditAction>([
    'tambah',
    'ubah',
    'hapus',
    'bayar',
    'batal',
    'sinkron',
  ]);

  const auditLogs: AuditLogEntry[] = [];
  for (let i = 1; i < historiRows.length; i++) {
    const row = historiRows[i] ?? [];
    const id = String(row[0] ?? '').trim();
    const timestamp = String(row[1] ?? '').trim();
    const summary = String(row[6] ?? '').trim();
    if (!id || !timestamp || !summary) continue;
    const rawEntity = String(row[3] ?? '').trim() as AuditEntity;
    const rawAction = String(row[4] ?? '').trim() as AuditAction;
    auditLogs.push({
      id,
      timestamp,
      actorEmail: String(row[2] ?? '').trim(),
      entity: validEntities.has(rawEntity) ? rawEntity : 'pengaturan',
      action: validActions.has(rawAction) ? rawAction : 'ubah',
      targetId: String(row[5] ?? '').trim(),
      summary,
      details: String(row[7] ?? '').trim(),
    });
  }

  const adminUsers: AdminUserRecord[] = [];
  for (let i = 1; i < adminUserRows.length; i++) {
    const row = adminUserRows[i] ?? [];
    const username = String(row[0] ?? '').trim().toLowerCase();
    const passwordHash = String(row[2] ?? '').trim();
    const salt = String(row[3] ?? '').trim();
    if (!username || !passwordHash || !salt) continue;
    const col4 = String(row[4] ?? '').trim().toLowerCase();
    const hasRoleCol = col4 === 'admin' || col4 === 'pengurus';
    const role = hasRoleCol ? (col4 as 'admin' | 'pengurus') : 'admin';
    const createdAt = String((hasRoleCol ? row[5] : row[4]) ?? '').trim() || new Date().toISOString();
    const updatedAt = String((hasRoleCol ? row[6] : row[5]) ?? '').trim() || new Date().toISOString();
    adminUsers.push({
      username,
      displayName: String(row[1] ?? username).trim() || username,
      passwordHash,
      salt,
      role,
      createdAt,
      updatedAt,
    });
  }

  const hadExistingData = residents.length > 0 || duesPayments.length > 0 || transactions.length > 0;

  return {
    residents: residents.length > 0 ? residents : fallbackStore.residents,
    duesPayments,
    transactions,
    auditLogs: auditLogs.length > 0 ? auditLogs : fallbackStore.auditLogs,
    adminUsers,
    settings,
    hadExistingData,
  };
}

export function isValidAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'script.google.com' &&
      /^\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

interface AppsScriptResponse {
  ok?: boolean;
  error?: string;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  title?: string;
  syncedAt?: string;
  data?: {
    residents?: Resident[];
    duesPayments?: DuesPayment[];
    transactions?: CashTransaction[];
    auditLogs?: AuditLogEntry[];
    adminUsers?: AdminUserRecord[];
    settings?: CommunitySettings;
    sheetResidentsCount?: number;
    hadExistingData?: boolean;
  };
}

function normalizeAdminUsersList(raw: unknown): AdminUserRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: AdminUserRecord[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<AdminUserRecord>;
    const username = typeof rec.username === 'string' ? rec.username.trim().toLowerCase() : '';
    const passwordHash = typeof rec.passwordHash === 'string' ? rec.passwordHash.trim() : '';
    const salt = typeof rec.salt === 'string' ? rec.salt.trim() : '';
    if (!username || !passwordHash || !salt || seen.has(username)) continue;
    seen.add(username);
    out.push({
      username,
      displayName:
        typeof rec.displayName === 'string' && rec.displayName.trim()
          ? rec.displayName.trim()
          : username,
      passwordHash,
      salt,
      role: rec.role === 'pengurus' ? 'pengurus' : 'admin',
      createdAt:
        typeof rec.createdAt === 'string' && rec.createdAt.trim()
          ? rec.createdAt.trim()
          : new Date().toISOString(),
      updatedAt:
        typeof rec.updatedAt === 'string' && rec.updatedAt.trim()
          ? rec.updatedAt.trim()
          : new Date().toISOString(),
    });
  }
  return out;
}

async function callAppsScript(
  appsScriptUrl: string,
  action: string,
  payload?: unknown,
  timeoutMs?: number,
): Promise<AppsScriptResponse> {
  if (!isValidAppsScriptUrl(appsScriptUrl)) {
    throw new Error(
      'URL Google Apps Script tidak valid. Harus berupa https://script.google.com/macros/s/.../exec',
    );
  }

  const signal =
    timeoutMs && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  const res = await fetch(appsScriptUrl.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({ action, payload }),
    redirect: 'follow',
    signal,
  });

  const text = await res.text();
  if (
    res.url.includes('accounts.google.com') ||
    text.trim().startsWith('<!DOCTYPE') ||
    text.trim().startsWith('<html')
  ) {
    const err = new Error(
      'Deployment Apps Script meminta login Google. Di editor Apps Script: klik Deploy -> Kelola deployment -> ubah "Yang memiliki akses" menjadi "Siapa saja" (Anyone).',
    ) as Error & { status?: number };
    err.status = 403;
    throw err;
  }

  let parsed: AppsScriptResponse;
  try {
    parsed = JSON.parse(text) as AppsScriptResponse;
  } catch {
    throw new Error(`Respons Apps Script tidak valid (HTTP ${res.status}).`);
  }

  if (!res.ok || parsed.ok === false) {
    throw new Error(parsed.error || `Gagal menjalankan Apps Script (HTTP ${res.status}).`);
  }

  return parsed;
}

export async function pushStoreToAppsScript(
  appsScriptUrl: string,
  store: PersistedStore,
  timeoutMs = 20000,
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  syncedAt: string;
}> {
  const payload: Record<string, unknown> = {
    residents: store.residents,
    duesPayments: store.duesPayments,
    transactions: store.transactions,
    settings: store.settings,
    auditLogs: store.auditLogs,
  };
  if (Array.isArray(store.adminUsers) && store.adminUsers.length > 0) {
    payload.adminUsers = store.adminUsers;
  }

  const result = await callAppsScript(appsScriptUrl, 'sync_all', payload, timeoutMs);

  return {
    spreadsheetId: result.spreadsheetId || store.spreadsheet?.spreadsheetId || '',
    spreadsheetUrl: result.spreadsheetUrl || store.spreadsheet?.spreadsheetUrl || '',
    title: result.title || store.spreadsheet?.title || 'Google Spreadsheet Dinaya Garden City',
    syncedAt: result.syncedAt || new Date().toISOString(),
  };
}

export async function pushAdminUsersToAppsScript(
  appsScriptUrl: string,
  adminUsers: AdminUserRecord[],
  auditLogs: AuditLogEntry[],
  timeoutMs = 15000,
): Promise<string> {
  const result = await callAppsScript(
    appsScriptUrl,
    'sync_users',
    { adminUsers, auditLogs },
    timeoutMs,
  );
  return result.syncedAt || new Date().toISOString();
}

export async function pullStoreFromAppsScript(
  appsScriptUrl: string,
  fallbackStore: PersistedStore,
  timeoutMs = 15000,
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  syncedAt: string;
  residents: Resident[];
  duesPayments: DuesPayment[];
  transactions: CashTransaction[];
  auditLogs: AuditLogEntry[];
  adminUsers: AdminUserRecord[];
  settings: CommunitySettings;
  sheetResidentsCount: number;
  hadExistingData: boolean;
}> {
  const result = await callAppsScript(appsScriptUrl, 'pull_full', undefined, timeoutMs);
  const data = result.data ?? {};
  const sheetResidentsCount =
    typeof data.sheetResidentsCount === 'number'
      ? data.sheetResidentsCount
      : Array.isArray(data.residents)
        ? data.residents.length
        : 0;
  const residents =
    Array.isArray(data.residents) && data.residents.length > 0
      ? data.residents
      : fallbackStore.residents;
  const duesPayments = Array.isArray(data.duesPayments) ? data.duesPayments : [];
  const transactions = Array.isArray(data.transactions) ? data.transactions : [];
  const auditLogs =
    Array.isArray(data.auditLogs) && data.auditLogs.length > 0
      ? data.auditLogs
      : fallbackStore.auditLogs;
  const adminUsers = normalizeAdminUsersList(data.adminUsers);
  const settings = data.settings ?? fallbackStore.settings;
  const hadExistingData = Boolean(
    data.hadExistingData ||
      sheetResidentsCount > 0 ||
      duesPayments.length > 0 ||
      transactions.length > 0,
  );

  return {
    spreadsheetId: result.spreadsheetId || fallbackStore.spreadsheet?.spreadsheetId || '',
    spreadsheetUrl: result.spreadsheetUrl || fallbackStore.spreadsheet?.spreadsheetUrl || '',
    title: result.title || fallbackStore.spreadsheet?.title || 'Google Spreadsheet Dinaya Garden City',
    syncedAt: result.syncedAt || new Date().toISOString(),
    residents,
    duesPayments,
    transactions,
    auditLogs,
    adminUsers,
    settings,
    sheetResidentsCount,
    hadExistingData,
  };
}

export async function fetchAdminUsersFromAppsScript(
  appsScriptUrl: string,
  timeoutMs = 15000,
): Promise<{ ok: true; users: AdminUserRecord[] } | { ok: false }> {
  if (!isValidAppsScriptUrl(appsScriptUrl)) return { ok: false };
  try {
    const result = await callAppsScript(appsScriptUrl, 'pull_full', undefined, timeoutMs);
    return {
      ok: true,
      users: normalizeAdminUsersList(result.data?.adminUsers),
    };
  } catch {
    return { ok: false };
  }
}

export async function hydrateAdminUsersFromAppsScript(
  appsScriptUrl: string,
): Promise<AdminUserRecord[]> {
  const res = await fetchAdminUsersFromAppsScript(appsScriptUrl, 15000);
  return res.ok ? res.users : [];
}

export async function syncStateWithAppsScriptIfDue(
  store: PersistedStore,
  defaultAppsScriptUrl: string,
  force = false,
): Promise<boolean> {
  const appsScriptUrl = store.spreadsheet?.appsScriptUrl || defaultAppsScriptUrl;
  if (!isValidAppsScriptUrl(appsScriptUrl) || !store.spreadsheet) return false;

  const nowMs = Date.now();
  const lastPullMs = store.spreadsheet.lastSheetPullAt
    ? Date.parse(store.spreadsheet.lastSheetPullAt)
    : 0;
  if (!force && Number.isFinite(lastPullMs) && nowMs - lastPullMs < 15_000) {
    return false;
  }

  const nowIso = new Date(nowMs).toISOString();
  store.spreadsheet.lastSheetPullAt = nowIso;

  try {
    if (!force && store.spreadsheet.hasPendingSync) {
      const pushed = await pushStoreToAppsScript(appsScriptUrl, store, 20000);
      store.spreadsheet.lastSyncedAt = pushed.syncedAt;
      store.spreadsheet.lastSyncError = '';
      store.spreadsheet.hasPendingSync = false;
      return true;
    }

    const pulled = await pullStoreFromAppsScript(appsScriptUrl, store, 15000);

    // If Data_Warga tab in Google Sheets is still empty while we have residents, seed all tabs to Google Sheets
    if (pulled.sheetResidentsCount === 0 && store.residents.length > 0) {
      const pushed = await pushStoreToAppsScript(appsScriptUrl, store, 20000);
      store.spreadsheet.lastSyncedAt = pushed.syncedAt;
      store.spreadsheet.lastSyncError = '';
      store.spreadsheet.hasPendingSync = false;
      return true;
    }

    if (pulled.hadExistingData) {
      store.residents = pulled.residents;
      store.duesPayments = pulled.duesPayments;
      store.transactions = pulled.transactions;
      store.auditLogs = pulled.auditLogs;
      store.settings = pulled.settings;
    }
    if (pulled.adminUsers.length > 0) {
      store.adminUsers = pulled.adminUsers;
    } else if ((store.adminUsers ?? []).length > 0) {
      // Restore Akun_Pengurus in Google Sheets if local store has users and Sheet tab was blank
      await pushAdminUsersToAppsScript(appsScriptUrl, store.adminUsers ?? [], store.auditLogs, 15000);
    }
    store.spreadsheet.lastSyncedAt = pulled.syncedAt;
    store.spreadsheet.lastSyncError = '';
    store.spreadsheet.hasPendingSync = false;
    return true;
  } catch (err) {
    store.spreadsheet.lastSyncError =
      err instanceof Error ? err.message : 'Gagal terhubung ke Google Apps Script.';
    return true;
  }
}

