import type { AuditAction, AuditEntity } from '../types.ts';
import type { AppLang } from './format.ts';

export type { AppLang };

const CATEGORY_EN_MAP: Record<string, string> = {
  'Iuran Bulanan': 'Monthly Dues',
  'Saldo Awal Kas': 'Opening Cash Balance',
  'Sumbangan / Donasi': 'Donations / Contributions',
  'Dana Sosial': 'Social Fund',
  'Sewa Fasilitas Umum': 'Public Facility Rental',
  'Lain-lain Masuk': 'Other Income',
  'Keamanan & Satpam': 'Security & Guards',
  'Kebersihan & Sampah': 'Cleaning & Waste',
  'Listrik Jalan & Pos': 'Street & Post Electricity',
  'Pemeliharaan Taman & Fasum': 'Park & Facility Maintenance',
  'Kegiatan Warga': 'Community Events',
  'Administrasi & ATK': 'Admin & Stationery',
  'Perbaikan Infrastruktur': 'Infrastructure Repairs',
  'Lain-lain Keluar': 'Other Expenses',
};

const HOUSE_STATUS_EN_MAP: Record<string, string> = {
  'Dihuni Pemilik': 'Owner Occupied',
  Kontrak: 'Rented',
  Kosong: 'Vacant',
};

const PAYMENT_METHOD_EN_MAP: Record<string, string> = {
  Transfer: 'Bank Transfer',
  Tunai: 'Cash',
};

const AUDIT_ENTITY_LABELS_ID: Record<AuditEntity, string> = {
  iuran: 'Iuran Warga',
  kas_masuk: 'Kas Masuk',
  kas_keluar: 'Kas Keluar',
  warga: 'Data Warga',
  pengaturan: 'Pengaturan',
  spreadsheet: 'Sinkronisasi',
};

const AUDIT_ENTITY_LABELS_EN: Record<AuditEntity, string> = {
  iuran: 'Resident Dues',
  kas_masuk: 'Cash Inflow',
  kas_keluar: 'Cash Outflow',
  warga: 'Residents',
  pengaturan: 'Settings',
  spreadsheet: 'Sync',
};

const AUDIT_ACTION_LABELS_EN: Record<AuditAction, string> = {
  tambah: 'add',
  ubah: 'update',
  hapus: 'delete',
  bayar: 'pay',
  batal: 'cancel',
  sinkron: 'sync',
};

export function translateCategory(category: string, lang: AppLang): string {
  if (lang === 'id') return category;
  return CATEGORY_EN_MAP[category] ?? category;
}

export function translateHouseStatus(status: string, lang: AppLang): string {
  if (lang === 'id') return status;
  return HOUSE_STATUS_EN_MAP[status] ?? status;
}

export function translatePaymentMethod(method: string, lang: AppLang): string {
  if (lang === 'id') return method;
  return PAYMENT_METHOD_EN_MAP[method] ?? method;
}

export function getAuditEntityLabel(entity: AuditEntity, lang: AppLang): string {
  return lang === 'en' ? AUDIT_ENTITY_LABELS_EN[entity] : AUDIT_ENTITY_LABELS_ID[entity];
}

export function getAuditActionLabel(action: AuditAction, lang: AppLang): string {
  return lang === 'en' ? AUDIT_ACTION_LABELS_EN[action] ?? action : action;
}

export function getInitialLang(): AppLang {
  if (typeof window === 'undefined') return 'id';
  try {
    const saved = window.localStorage.getItem('dinaya_lang');
    if (saved === 'en' || saved === 'id') return saved;
  } catch {
    // ignore storage errors
  }
  return 'id';
}
