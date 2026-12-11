import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellRing,
  MessageCircle,
  Receipt,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildWhatsAppUrl, type BillingPayload } from '../lib/billing.ts';
import { formatPeriodLabel, formatRupiah, type AppLang } from '../lib/format.ts';
import type { CommunitySettings, Resident } from '../types.ts';

export interface ArrearsNotificationItem {
  resident: Resident;
  unpaidMonths: string[];
  totalDue: number;
  isOverdueMoreThanOneMonth: boolean;
}

type NotificationTab = 'nunggak' | 'belum' | 'semua';

interface DuesNotificationModalProps {
  open: boolean;
  selectedPeriod: string;
  items: ArrearsNotificationItem[];
  settings: CommunitySettings;
  isPengurus: boolean;
  lang: AppLang;
  onClose: () => void;
  onPayResident: (resident: Resident, monthsCount: number) => void;
  onOpenBilling: (payload: BillingPayload) => void;
}

export function DuesNotificationModal({
  open,
  selectedPeriod,
  items,
  settings,
  isPengurus,
  lang,
  onClose,
  onPayResident,
  onOpenBilling,
}: DuesNotificationModalProps) {
  const isEn = lang === 'en';
  const overdueMoreThanOne = useMemo(
    () => items.filter((item) => item.isOverdueMoreThanOneMonth),
    [items],
  );
  const unpaidCurrentOnly = useMemo(
    () => items.filter((item) => !item.isOverdueMoreThanOneMonth),
    [items],
  );

  const [tab, setTab] = useState<NotificationTab>(() =>
    overdueMoreThanOne.length > 0 ? 'nunggak' : 'belum',
  );
  const [blockFilter, setBlockFilter] = useState<string>('SEMUA');
  const [query, setQuery] = useState('');
  const [browserNotifStatus, setBrowserNotifStatus] = useState<string>('');

  const blocks = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.resident.blok) set.add(item.resident.blok);
    }
    return Array.from(set).sort();
  }, [items]);

  const activeList = useMemo(() => {
    const source =
      tab === 'nunggak'
        ? overdueMoreThanOne
        : tab === 'belum'
          ? unpaidCurrentOnly
          : items;
    const q = query.trim().toLowerCase();
    return source.filter((item) => {
      if (blockFilter !== 'SEMUA' && item.resident.blok !== blockFilter) return false;
      if (!q) return true;
      return (
        item.resident.id.toLowerCase().includes(q) ||
        item.resident.namaKonsumen.toLowerCase().includes(q) ||
        item.resident.namaPengontrak.toLowerCase().includes(q)
      );
    });
  }, [tab, overdueMoreThanOne, unpaidCurrentOnly, items, blockFilter, query]);

  if (!open) return null;

  const handleBrowserNotify = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserNotifStatus(
        isEn
          ? 'Browser does not support device notifications.'
          : 'Browser tidak mendukung notifikasi perangkat.',
      );
      return;
    }
    try {
      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (permission !== 'granted') {
        setBrowserNotifStatus(
          isEn
            ? 'Device notification permission was denied.'
            : 'Izin notifikasi perangkat ditolak browser.',
        );
        return;
      }
      const title =
        overdueMoreThanOne.length > 0
          ? isEn
            ? `Dinaya: ${overdueMoreThanOne.length} units overdue > 1 month`
            : `Dinaya: ${overdueMoreThanOne.length} warga nunggak > 1 bulan`
          : isEn
            ? `Dinaya: ${items.length} units unpaid (${formatPeriodLabel(selectedPeriod, 'en')})`
            : `Dinaya: ${items.length} warga belum bayar (${formatPeriodLabel(selectedPeriod, 'id')})`;
      const body =
        overdueMoreThanOne.length > 0
          ? isEn
            ? `${items.length} units unpaid through ${formatPeriodLabel(selectedPeriod, 'en')}.`
            : `${items.length} unit belum lunas hingga ${formatPeriodLabel(selectedPeriod, 'id')}.`
          : isEn
            ? 'Send WhatsApp billing reminders to unpaid residents.'
            : 'Segera kirim pengingat billing WhatsApp ke warga yang belum membayar.';
      new Notification(title, { body, icon: '/logo-dinaya.png' });
      setBrowserNotifStatus(
        isEn
          ? 'Reminder notification sent to your device.'
          : 'Notifikasi pengingat berhasil dikirim ke perangkat.',
      );
    } catch {
      setBrowserNotifStatus(
        isEn
          ? 'Browser notifications are restricted inside this iframe.'
          : 'Notifikasi browser dibatasi pada mode iframe ini.',
      );
    }
  };

  const makeBillingPayload = (item: ArrearsNotificationItem): BillingPayload => ({
    kind: 'invoice',
    receiptNo: `TAG-${item.resident.id}-${selectedPeriod}`,
    resident: item.resident,
    items: item.unpaidMonths.map((p) => ({
      period: p,
      amount: settings.monthlyDuesAmount,
    })),
    settings,
  });

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notif-modal-title"
    >
      <div className="flex max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <Bell className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="notif-modal-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
                {isEn ? 'Dues & Arrears Notifications' : 'Notifikasi Iuran & Tunggakan'}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                <span>
                  {isEn ? 'Through' : 'Periode s.d.'} {formatPeriodLabel(selectedPeriod, lang)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-red-700">
                  {isEn
                    ? `${overdueMoreThanOne.length} overdue > 1 mo`
                    : `${overdueMoreThanOne.length} nunggak > 1 bln`}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {isEn ? `${items.length} total unpaid` : `${items.length} total belum lunas`}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Tutup'}
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filter & Controls */}
        <div className="space-y-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid grid-cols-3 w-full sm:inline-flex sm:w-auto rounded-lg bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => setTab('nunggak')}
                className={`min-w-0 min-h-[38px] rounded-md px-1.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold leading-tight text-center cursor-pointer ${
                  tab === 'nunggak'
                    ? 'bg-white text-red-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isEn ? `Overdue (${overdueMoreThanOne.length})` : `Nunggak >1 Bln (${overdueMoreThanOne.length})`}
              </button>
              <button
                type="button"
                onClick={() => setTab('belum')}
                className={`min-w-0 min-h-[38px] rounded-md px-1.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold leading-tight text-center cursor-pointer ${
                  tab === 'belum'
                    ? 'bg-white text-amber-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isEn ? `Unpaid (${unpaidCurrentOnly.length})` : `Belum (${unpaidCurrentOnly.length})`}
              </button>
              <button
                type="button"
                onClick={() => setTab('semua')}
                className={`min-w-0 min-h-[38px] rounded-md px-1.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold leading-tight text-center cursor-pointer ${
                  tab === 'semua'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isEn ? `All (${items.length})` : `Semua (${items.length})`}
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleBrowserNotify()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5 text-teal-700" />
              <span>{isEn ? 'Test Device Notification' : 'Tes Notifikasi HP/PC'}</span>
            </button>
          </div>

          {browserNotifStatus && (
            <p className="text-xs font-medium text-teal-800">{browserNotifStatus}</p>
          )}

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <select
              value={blockFilter}
              onChange={(e) => setBlockFilter(e.target.value)}
              aria-label={isEn ? 'Filter Block' : 'Filter Blok'}
              className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-700 focus:outline-none"
            >
              <option value="SEMUA">{isEn ? 'All Blocks' : 'Semua Blok'}</option>
              {blocks.map((b) => (
                <option key={b} value={b}>
                  {isEn ? `Block ${b}` : `Blok ${b}`}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isEn ? 'Search unit or resident name...' : 'Cari unit atau nama warga...'}
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {activeList.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <div className="text-sm font-semibold text-slate-800">
                {tab === 'nunggak'
                  ? isEn
                    ? 'No residents are overdue by more than 1 month.'
                    : 'Tidak ada warga yang menunggak lebih dari 1 bulan.'
                  : isEn
                    ? 'No arrears found for this filter.'
                    : 'Tidak ada data tunggakan pada filter ini.'}
              </div>
              <p className="text-xs text-slate-500">
                {isEn
                  ? `Billing starts from ${formatPeriodLabel('2026-12', 'en')} through ${formatPeriodLabel(selectedPeriod, 'en')}.`
                  : `Periode penagihan dimulai dari Desember 2026 s.d. ${formatPeriodLabel(selectedPeriod, 'id')}.`}
              </p>
            </div>
          ) : (
            activeList.map((item) => {
              const { resident, unpaidMonths, totalDue, isOverdueMoreThanOneMonth } = item;
              const displayName = resident.namaPengontrak || resident.namaKonsumen;
              const billingPayload = makeBillingPayload(item);
              const waUrl = buildWhatsAppUrl(billingPayload, lang);
              const periodSummary =
                unpaidMonths.length === 1
                  ? formatPeriodLabel(unpaidMonths[0], lang)
                  : `${formatPeriodLabel(unpaidMonths[0], lang)} – ${formatPeriodLabel(unpaidMonths[unpaidMonths.length - 1], lang)}`;

              return (
                <div
                  key={resident.id}
                  className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono-tabular text-xs font-bold text-slate-900">
                        {resident.id}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {displayName}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {isOverdueMoreThanOneMonth ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {isEn
                              ? `Overdue ${unpaidMonths.length} months`
                              : `Nunggak ${unpaidMonths.length} bulan`}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{isEn ? 'Unpaid 1 month' : 'Belum bayar 1 bulan'}</span>
                        </span>
                      )}
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-slate-600">{periodSummary}</span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-mono-tabular font-bold text-slate-900">
                        {formatRupiah(totalDue)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isPengurus && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Send WA' : 'Kirim WA'}</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenBilling(billingPayload)}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <Receipt className="h-3.5 w-3.5 text-slate-600" />
                      <span>
                        {isPengurus
                          ? isEn
                            ? 'Invoice'
                            : 'Billing'
                          : isEn
                            ? 'View Invoice'
                            : 'Lihat Tagihan'}
                      </span>
                    </button>

                    {isPengurus && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPayResident(resident, unpaidMonths.length);
                        }}
                        className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                      >
                        {isEn ? 'Pay Dues' : 'Bayar Iuran'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
