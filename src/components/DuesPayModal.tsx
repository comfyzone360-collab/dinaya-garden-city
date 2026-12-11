import { Minus, Plus, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { formatPeriodLabel, formatRupiah, getTodayIso, shiftPeriod, type AppLang } from '../lib/format.ts';
import type { DuesPayment, PaymentMethod, Resident } from '../types.ts';

export const BILLING_START_PERIOD = '2026-12';
const QUICK_MONTH_OPTIONS = [1, 2, 3, 6, 12];

interface DuesPayModalProps {
  open: boolean;
  resident: Resident | null;
  defaultAmount: number;
  initialMonthsCount?: number;
  duesPayments: DuesPayment[];
  lang: AppLang;
  onClose: () => void;
  onConfirmPay: (payload: {
    resident: Resident;
    periods: string[];
    amountPerMonth: number;
    paidAt: string;
    method: PaymentMethod;
    note: string;
    saveAsDefault?: boolean;
  }) => void;
}

export function DuesPayModal({
  open,
  resident,
  defaultAmount,
  initialMonthsCount,
  duesPayments,
  lang,
  onClose,
  onConfirmPay,
}: DuesPayModalProps) {
  const isEn = lang === 'en';
  const [monthsCount, setMonthsCount] = useState<number>(1);
  const [amountPerMonth, setAmountPerMonth] = useState(String(defaultAmount));
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [paidAt, setPaidAt] = useState(getTodayIso());
  const [method, setMethod] = useState<PaymentMethod>('Transfer');
  const [note, setNote] = useState('');

  const paidSet = useMemo(() => {
    const set = new Set<string>();
    if (!resident) return set;
    for (const d of duesPayments) {
      if (d.residentId === resident.id) set.add(d.period);
    }
    return set;
  }, [duesPayments, resident]);

  useEffect(() => {
    if (open && resident) {
      const initial = Math.max(1, Math.min(24, initialMonthsCount ?? 1));
      setMonthsCount(initial);
      setAmountPerMonth(String(defaultAmount));
      setSaveAsDefault(false);
      setPaidAt(getTodayIso());
      setMethod('Transfer');
      setNote('');
    }
  }, [open, defaultAmount, initialMonthsCount, resident]);

  const clampedMonths = Math.max(1, Math.min(24, monthsCount || 1));

  // Automatically pick the next N unpaid months chronologically from BILLING_START_PERIOD
  const selectedPeriods = useMemo(() => {
    if (!resident) return [];
    const list: string[] = [];
    let cursor = BILLING_START_PERIOD;
    let guard = 0;
    while (list.length < clampedMonths && guard < 72) {
      if (!paidSet.has(cursor)) {
        list.push(cursor);
      }
      cursor = shiftPeriod(cursor, 1);
      guard += 1;
    }
    return list;
  }, [resident, clampedMonths, paidSet]);

  if (!open || !resident) return null;

  const parsedPerMonth = Number.parseInt(amountPerMonth.replace(/[^0-9]/g, ''), 10) || 0;
  const totalAmount = parsedPerMonth * selectedPeriods.length;
  const isDifferentFromDefault = parsedPerMonth > 0 && parsedPerMonth !== defaultAmount;

  const firstPeriod = selectedPeriods[0];
  const lastPeriod = selectedPeriods[selectedPeriods.length - 1];
  const periodRangeText =
    selectedPeriods.length === 0
      ? '-'
      : selectedPeriods.length === 1
        ? formatPeriodLabel(firstPeriod, lang)
        : `${formatPeriodLabel(firstPeriod, lang)} — ${formatPeriodLabel(lastPeriod, lang)}`;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedPeriods.length === 0 || parsedPerMonth <= 0) return;
    onConfirmPay({
      resident,
      periods: selectedPeriods,
      amountPerMonth: parsedPerMonth,
      paidAt,
      method,
      note: note.trim(),
      saveAsDefault: isDifferentFromDefault && saveAsDefault,
    });
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dues-pay-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-lg overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <h2 id="dues-pay-title" className="font-display text-lg font-bold text-slate-900">
              {isEn ? 'Pay Resident Dues' : 'Bayar Iuran Warga'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 break-words">
              Unit <span className="font-mono-tabular font-semibold text-slate-800">{resident.id}</span> ·{' '}
              {resident.namaPengontrak || resident.namaKonsumen}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Tutup'}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Bayar Berapa Bulan */}
          <div className="space-y-2.5">
            <label htmlFor="dues-months-count" className="block text-xs font-semibold text-slate-700">
              {isEn ? 'Number of Months to Pay' : 'Bayar Berapa Bulan'}
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMonthsCount((prev) => Math.max(1, prev - 1))}
                disabled={clampedMonths <= 1}
                aria-label={isEn ? 'Decrease months' : 'Kurangi jumlah bulan'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <Minus className="h-4 w-4" />
              </button>

              <div className="relative flex-1">
                <input
                  id="dues-months-count"
                  type="number"
                  min={1}
                  max={24}
                  value={monthsCount}
                  onChange={(e) => {
                    const val = Number.parseInt(e.target.value, 10);
                    setMonthsCount(Number.isFinite(val) ? Math.max(1, Math.min(24, val)) : 1);
                  }}
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 pr-16 text-center font-mono-tabular text-base font-bold text-slate-900 focus:border-teal-700 focus:outline-none"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500">
                  {isEn ? 'Months' : 'Bulan'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMonthsCount((prev) => Math.min(24, prev + 1))}
                disabled={clampedMonths >= 24}
                aria-label={isEn ? 'Increase months' : 'Tambah jumlah bulan'}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {QUICK_MONTH_OPTIONS.map((count) => {
                const active = clampedMonths === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setMonthsCount(count)}
                    className={`min-h-[38px] rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'border-teal-700 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {count} {isEn ? 'Mo' : 'Bln'}
                  </button>
                );
              })}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">
                  {isEn ? 'Periods covered:' : 'Periode yang dibayar:'}
                </span>
                <span className="font-semibold text-slate-900 text-right">{periodRangeText}</span>
              </div>
              {selectedPeriods.length > 1 && selectedPeriods.length <= 6 && (
                <div className="mt-1 text-[11px] text-slate-500">
                  {selectedPeriods.map((p) => formatPeriodLabel(p, lang)).join(', ')}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700">
                {isEn ? 'Payment Date' : 'Tanggal Bayar'}
              </label>
              <input
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                required
                className="mt-1 min-h-[44px] w-full max-w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700">
                {isEn ? 'Payment Method' : 'Metode Bayar'}
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="Transfer">{isEn ? 'Bank Transfer' : 'Transfer'}</option>
                <option value="Tunai">{isEn ? 'Cash' : 'Tunai'}</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-slate-700">
                  {isEn ? 'Dues per Month (Rp)' : 'Iuran per Bulan (Rp)'}
                </label>
                <input
                  type="number"
                  min={1000}
                  step={1}
                  value={amountPerMonth}
                  onChange={(e) => setAmountPerMonth(e.target.value)}
                  required
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>
              <div className="min-w-0 rounded-lg border border-teal-200 bg-teal-50/70 px-3 py-2 flex flex-col justify-center">
                <span className="text-[11px] font-medium text-teal-800">
                  {isEn
                    ? `Total (${selectedPeriods.length} ${selectedPeriods.length === 1 ? 'month' : 'months'})`
                    : `Total (${selectedPeriods.length} bulan)`}
                </span>
                <span className="font-mono-tabular text-base font-bold text-teal-900 truncate">
                  {formatRupiah(totalAmount)}
                </span>
              </div>
            </div>

            {isDifferentFromDefault && (
              <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveAsDefault}
                  onChange={(e) => setSaveAsDefault(e.target.checked)}
                  className="h-4 w-4 accent-teal-700"
                />
                <span>
                  {isEn ? (
                    <>
                      Set <strong className="font-mono-tabular">{formatRupiah(parsedPerMonth)}</strong> as default monthly dues
                    </>
                  ) : (
                    <>
                      Jadikan <strong className="font-mono-tabular">{formatRupiah(parsedPerMonth)}</strong> sebagai default iuran bulanan
                    </>
                  )}
                </span>
              </label>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {isEn ? 'Note (Optional)' : 'Catatan (Opsional)'}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={isEn ? 'Example: BCA Transfer by Budi' : 'Contoh: Transfer BCA a.n. Budi'}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-initial min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Cancel' : 'Batal'}
            </button>
            <button
              type="submit"
              disabled={selectedPeriods.length === 0 || parsedPerMonth <= 0}
              className="flex-1 sm:flex-initial min-h-[44px] rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {isEn
                ? `Pay ${selectedPeriods.length} ${selectedPeriods.length === 1 ? 'Month' : 'Months'}`
                : `Bayar ${selectedPeriods.length} Bulan`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
