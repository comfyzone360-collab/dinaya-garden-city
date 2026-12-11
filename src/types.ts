export type PaymentMethod = 'Transfer' | 'Tunai';

export type TransactionType = 'masuk' | 'keluar';

export interface Resident {
  id: string; // e.g. "A-01"
  no: number;
  blok: string;
  noRumah: string;
  namaKonsumen: string;
  noHp: string;
  namaPasangan: string;
  noHpPasangan: string;
  bidangPekerjaan: string;
  statusRumah: string;
  namaPengontrak: string;
  masaKontrak: string;
  noHpPengontrak: string;
  isActive: boolean;
}

export interface DuesPayment {
  id: string;
  residentId: string;
  period: string; // YYYY-MM
  amount: number;
  paidAt: string; // YYYY-MM-DD
  method: PaymentMethod;
  note: string;
  recordedBy: string;
  transactionId: string;
  createdAt: string;
}

export interface CashTransaction {
  id: string;
  type: TransactionType;
  date: string; // YYYY-MM-DD
  category: string;
  description: string;
  counterparty: string;
  amount: number;
  method: PaymentMethod;
  residentId?: string;
  period?: string;
  recordedBy: string;
  createdAt: string;
}

export interface CommunitySettings {
  communityName: string;
  monthlyDuesAmount: number;
  treasurerName: string;
  bankInfo: string;
  kasMasukCategories: string[];
  kasKeluarCategories: string[];
  updatedAt: string;
}

export interface SpreadsheetConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  linkedByEmail: string;
  allowedEmails: string[];
  lastSyncedAt: string;
  appsScriptUrl?: string;
  lastSheetPullAt?: string;
  lastSyncError?: string;
  hasPendingSync?: boolean;
}

export type UserRole = 'admin' | 'pengurus';

export interface AdminUserRecord {
  username: string;
  displayName: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface PublicAdminUser {
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export type AuditEntity =
  | 'iuran'
  | 'kas_masuk'
  | 'kas_keluar'
  | 'warga'
  | 'pengaturan'
  | 'spreadsheet';

export type AuditAction = 'tambah' | 'ubah' | 'hapus' | 'bayar' | 'batal' | 'sinkron';

export interface AuditLogEntry {
  id: string;
  timestamp: string; // ISO
  actorEmail: string;
  entity: AuditEntity;
  action: AuditAction;
  targetId: string;
  summary: string;
  details: string;
}

export interface PublicAppState {
  residents: Resident[];
  duesPayments: DuesPayment[];
  transactions: CashTransaction[];
  auditLogs: AuditLogEntry[];
  settings: CommunitySettings;
  spreadsheet: {
    connected: boolean;
    spreadsheetId: string;
    spreadsheetUrl: string;
    title: string;
    lastSyncedAt: string;
    linkedByEmail: string;
    appsScriptUrl?: string;
    lastSyncError?: string;
  };
  isPengurus: boolean;
  pengurusEmail: string | null;
  pengurusRole: UserRole | null;
}

export const KAS_MASUK_CATEGORIES = [
  'Iuran Bulanan',
  'Saldo Awal Kas',
  'Sumbangan / Donasi',
  'Dana Sosial',
  'Sewa Fasilitas Umum',
  'Lain-lain Masuk',
] as const;

export const KAS_KELUAR_CATEGORIES = [
  'Keamanan & Satpam',
  'Kebersihan & Sampah',
  'Listrik Jalan & Pos',
  'Pemeliharaan Taman & Fasum',
  'Kegiatan Warga',
  'Administrasi & ATK',
  'Perbaikan Infrastruktur',
  'Lain-lain Keluar',
] as const;
