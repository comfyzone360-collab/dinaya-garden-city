export type AppLang = 'id' | 'en';

const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

export function formatRupiah(amount: number): string {
  return rupiahFormatter.format(Math.round(amount || 0));
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTH_NAMES_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const SHORT_MONTHS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatPeriodLabel(period: string, lang: AppLang = 'id'): string {
  const [year, month] = period.split('-');
  const mIdx = Number.parseInt(month ?? '', 10) - 1;
  if (!year || mIdx < 0 || mIdx > 11) return period;
  const list = lang === 'en' ? MONTH_NAMES_EN : MONTH_NAMES_ID;
  return `${list[mIdx]} ${year}`;
}

export function getShortMonthLabel(monthNum: number, lang: AppLang = 'id'): string {
  const list = lang === 'en' ? SHORT_MONTHS_EN : SHORT_MONTHS_ID;
  return list[monthNum - 1] ?? String(monthNum);
}

export function formatShortPeriodLabel(period: string, lang: AppLang = 'id'): string {
  const [year, month] = period.split('-');
  const mIdx = Number.parseInt(month ?? '', 10) - 1;
  if (!year || mIdx < 0 || mIdx > 11) return period;
  const list = lang === 'en' ? SHORT_MONTHS_EN : SHORT_MONTHS_ID;
  return `${list[mIdx]} ${year}`;
}

export function formatDateId(isoDate: string, lang: AppLang = 'id'): string {
  if (!isoDate) return '-';
  const [year, month, day] = isoDate.slice(0, 10).split('-');
  const mIdx = Number.parseInt(month ?? '', 10) - 1;
  if (!year || !day || mIdx < 0 || mIdx > 11) return isoDate;
  const list = lang === 'en' ? SHORT_MONTHS_EN : SHORT_MONTHS_ID;
  return `${day} ${list[mIdx]} ${year}`;
}

export function formatTimestampId(iso: string, lang: AppLang = 'id'): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(lang === 'en' ? 'en-US' : 'id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getCurrentPeriod(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftPeriod(period: string, deltaMonths: number): string {
  const [yStr, mStr] = period.split('-');
  const y = Number.parseInt(yStr ?? '', 10) || new Date().getFullYear();
  const m = (Number.parseInt(mStr ?? '', 10) || 1) - 1;
  const dt = new Date(y, m + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number): string => {
    const str = String(val ?? '');
    if (/[;"\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(';'), ...rows.map((r) => r.map(escapeCell).join(';'))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
