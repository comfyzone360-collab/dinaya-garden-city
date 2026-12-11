import { ArrowDownLeft, ArrowRight, ArrowUpRight, Wallet, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatDateId,
  formatPeriodLabel,
  formatRupiah,
  formatShortPeriodLabel,
  shiftPeriod,
  type AppLang,
} from '../lib/format.ts';
import { translateCategory } from '../lib/i18n.ts';
import type { CashTransaction } from '../types.ts';

export type BreakdownMode = 'saldo' | 'masuk' | 'keluar';

interface CashBreakdownModalProps {
  open: boolean;
  mode: BreakdownMode;
  selectedPeriod: string;
  transactions: CashTransaction[];
  isPengurus: boolean;
  lang: AppLang;
  onClose: () => void;
  onNavigateLedger: (tab: 'masuk' | 'keluar', category?: string) => void;
}

export function CashBreakdownModal({
  open,
  mode,
  selectedPeriod,
  transactions,
  isPengurus,
  lang,
  onClose,
  onNavigateLedger,
}: CashBreakdownModalProps) {
  const [scope, setScope] = useState<'dua_bulan' | 'bulan'>('dua_bulan');
  const isEn = lang === 'en';

  const prevPeriod = useMemo(() => shiftPeriod(selectedPeriod, -1), [selectedPeriod]);
  const nextPeriod = useMemo(() => shiftPeriod(selectedPeriod, 1), [selectedPeriod]);

  const effectiveScope = mode === 'saldo' ? 'dua_bulan' : scope;

  // Compute true continuous rolling balances across all months
  const rolling = useMemo(() => {
    let openingBeforePrev = 0;
    let prevMasuk = 0;
    let prevKeluar = 0;
    let currMasuk = 0;
    let currKeluar = 0;
    let totalRollingSaldo = 0;

    for (const tx of transactions) {
      const p = tx.date.slice(0, 7);
      const signed = tx.type === 'masuk' ? tx.amount : -tx.amount;
      totalRollingSaldo += signed;

      if (p < prevPeriod) {
        openingBeforePrev += signed;
      } else if (p === prevPeriod) {
        if (tx.type === 'masuk') prevMasuk += tx.amount;
        else prevKeluar += tx.amount;
      } else if (p === selectedPeriod) {
        if (tx.type === 'masuk') currMasuk += tx.amount;
        else currKeluar += tx.amount;
      }
    }

    const prevClosing = openingBeforePrev + prevMasuk - prevKeluar;
    const currClosing = prevClosing + currMasuk - currKeluar;

    return {
      openingBeforePrev,
      prevMasuk,
      prevKeluar,
      prevClosing,
      currMasuk,
      currKeluar,
      currClosing,
      totalRollingSaldo,
    };
  }, [transactions, prevPeriod, selectedPeriod]);

  // Filter detail breakdown strictly to max 2 running months (prevPeriod & selectedPeriod)
  const filtered = useMemo(() => {
    return transactions
      .filter((tx) => {
        if (mode === 'masuk' && tx.type !== 'masuk') return false;
        if (mode === 'keluar' && tx.type !== 'keluar') return false;
        const p = tx.date.slice(0, 7);
        if (effectiveScope === 'bulan') {
          return p === selectedPeriod;
        }
        return p === prevPeriod || p === selectedPeriod;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [transactions, mode, effectiveScope, prevPeriod, selectedPeriod]);

  const summary = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    const masukCats = new Map<string, { total: number; count: number }>();
    const keluarCats = new Map<string, { total: number; count: number }>();

    for (const tx of filtered) {
      if (tx.type === 'masuk') {
        masuk += tx.amount;
        const prev = masukCats.get(tx.category) ?? { total: 0, count: 0 };
        masukCats.set(tx.category, { total: prev.total + tx.amount, count: prev.count + 1 });
      } else {
        keluar += tx.amount;
        const prev = keluarCats.get(tx.category) ?? { total: 0, count: 0 };
        keluarCats.set(tx.category, { total: prev.total + tx.amount, count: prev.count + 1 });
      }
    }

    return {
      masuk,
      keluar,
      masukByCat: Array.from(masukCats.entries()).sort((a, b) => b[1].total - a[1].total),
      keluarByCat: Array.from(keluarCats.entries()).sort((a, b) => b[1].total - a[1].total),
    };
  }, [filtered]);

  if (!open) return null;

  const prevShort = formatShortPeriodLabel(prevPeriod, lang);
  const currShort = formatShortPeriodLabel(selectedPeriod, lang);
  const nextShort = formatShortPeriodLabel(nextPeriod, lang);

  const title =
    mode === 'saldo'
      ? isEn
        ? 'Rolling Balance & Monthly Closing Breakdown'
        : 'Rincian Saldo Bergulir & Closing Bulanan'
      : mode === 'masuk'
        ? isEn
          ? 'Cash Inflow Breakdown'
          : 'Rincian Uang Kas Masuk'
        : isEn
          ? 'Cash Outflow Breakdown'
          : 'Rincian Uang Kas Keluar';

  const txUnitLabel = (count: number) =>
    isEn ? `${count} ${count === 1 ? 'transaction' : 'transactions'}` : `${count} transaksi`;

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cash-breakdown-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-2xl overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                mode === 'saldo'
                  ? 'bg-[#122320] text-[#C6A562]'
                  : mode === 'masuk'
                    ? 'bg-teal-50 text-teal-700'
                    : 'bg-red-50 text-red-700'
              }`}
            >
              {mode === 'saldo' ? (
                <Wallet className="h-5 w-5" />
              ) : mode === 'masuk' ? (
                <ArrowDownLeft className="h-5 w-5" />
              ) : (
                <ArrowUpRight className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 id="cash-breakdown-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
                {title}
              </h2>
              <p className="text-xs text-slate-500">
                {effectiveScope === 'bulan'
                  ? isEn
                    ? `Period ${formatPeriodLabel(selectedPeriod, lang)} (${txUnitLabel(filtered.length)})`
                    : `Periode ${formatPeriodLabel(selectedPeriod, lang)} (${filtered.length} transaksi)`
                  : isEn
                    ? `Showing 2 running months: ${prevShort} – ${currShort} (${txUnitLabel(filtered.length)})`
                    : `Menampilkan 2 bulan berjalan: ${prevShort} – ${currShort} (${filtered.length} transaksi)`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Tutup'}
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          {mode !== 'saldo' && (
            <div className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScope('dua_bulan')}
                className={`min-w-0 min-h-[38px] rounded-md px-2 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold leading-tight text-center cursor-pointer ${
                  scope === 'dua_bulan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {isEn
                  ? `2 Months (${prevShort}–${currShort})`
                  : `2 Bulan (${prevShort}–${currShort})`}
              </button>
              <button
                type="button"
                onClick={() => setScope('bulan')}
                className={`min-w-0 min-h-[38px] rounded-md px-2 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold leading-tight text-center cursor-pointer ${
                  scope === 'bulan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {isEn ? `${currShort} Only` : `${currShort} Saja`}
              </button>
            </div>
          )}

          {/* Rolling Closing Balance Flow across the 2 active months */}
          {mode === 'saldo' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {isEn ? 'Month-End Closing' : 'Closing Akhir'} {formatPeriodLabel(prevPeriod, lang)}
                  </div>
                  <div className="mt-1 font-mono-tabular text-lg font-bold text-slate-900">
                    {formatRupiah(rolling.prevClosing)}
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    {isEn ? 'In' : 'Masuk'}{' '}
                    <span className="font-mono-tabular text-teal-700">+{formatRupiah(rolling.prevMasuk)}</span> ·{' '}
                    {isEn ? 'Out' : 'Keluar'}{' '}
                    <span className="font-mono-tabular text-red-700">-{formatRupiah(rolling.prevKeluar)}</span>
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-teal-800">
                    {isEn
                      ? `Carried over as ${currShort} opening balance`
                      : `Dilanjutkan menjadi saldo awal ${currShort}`}
                  </div>
                </div>

                <div className="rounded-xl border border-[#122320] bg-[#122320] p-4 text-white">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[#E8D5A7]/85">
                    {isEn ? 'Continued in' : 'Dilanjutkan'} {formatPeriodLabel(selectedPeriod, lang)}
                  </div>
                  <div className="mt-1 font-mono-tabular text-lg font-bold text-white">
                    {formatRupiah(rolling.currClosing)}
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-300">
                    {isEn ? 'In' : 'Masuk'}{' '}
                    <span className="font-mono-tabular text-teal-300">+{formatRupiah(rolling.currMasuk)}</span> ·{' '}
                    {isEn ? 'Out' : 'Keluar'}{' '}
                    <span className="font-mono-tabular text-red-300">-{formatRupiah(rolling.currKeluar)}</span>
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-[#E8D5A7]">
                    {isEn
                      ? `Closing ${currShort} · Rolls into ${nextShort}`
                      : `Closing ${currShort} · Berlanjut ke ${nextShort}`}
                  </div>
                </div>
              </div>

              {rolling.totalRollingSaldo !== rolling.currClosing && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                  <span className="font-medium text-slate-600">
                    {isEn
                      ? `Total Current Rolling Balance (including periods after ${currShort})`
                      : `Total Saldo Kas Bergulir Saat Ini (termasuk periode setelah ${currShort})`}
                  </span>
                  <span className="font-mono-tabular font-bold text-slate-900">
                    {formatRupiah(rolling.totalRollingSaldo)}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
              <span className="text-xs font-semibold text-slate-600">
                {isEn
                  ? `Total ${mode === 'masuk' ? 'Cash Inflow' : 'Cash Outflow'} (${filtered.length} records)`
                  : `Total ${mode === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'} (${filtered.length} catatan)`}
              </span>
              <span
                className={`font-mono-tabular text-lg font-bold ${
                  mode === 'masuk' ? 'text-teal-800' : 'text-red-700'
                }`}
              >
                {formatRupiah(mode === 'masuk' ? summary.masuk : summary.keluar)}
              </span>
            </div>
          )}

          {/* Category Breakdown (2 Bulan Berjalan) */}
          {(mode === 'saldo' || mode === 'masuk') && summary.masukByCat.length > 0 && (
            <div>
              <h3 className="font-display text-xs font-bold text-slate-700 mb-2">
                {isEn ? 'Cash Inflow Sources by Category' : 'Sumber Kas Masuk per Kategori'} (
                {effectiveScope === 'bulan' ? currShort : `${prevShort} – ${currShort}`})
              </h3>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {summary.masukByCat.map(([cat, info]) =>
                  isPengurus ? (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateLedger('masuk', cat);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 text-left text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="min-w-0 font-medium text-slate-800 truncate">
                        {translateCategory(cat, lang)}{' '}
                        <span className="text-slate-400">({txUnitLabel(info.count)})</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 font-mono-tabular font-semibold text-teal-700 whitespace-nowrap">
                        <span>{formatRupiah(info.total)}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      </span>
                    </button>
                  ) : (
                    <div
                      key={cat}
                      className="flex w-full items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 text-xs"
                    >
                      <span className="min-w-0 font-medium text-slate-800 truncate">
                        {translateCategory(cat, lang)}{' '}
                        <span className="text-slate-400">({txUnitLabel(info.count)})</span>
                      </span>
                      <span className="shrink-0 font-mono-tabular font-semibold text-teal-700 whitespace-nowrap">
                        {formatRupiah(info.total)}
                      </span>
                    </div>
                  ),
                )}
              </div>
            </div>
          )}

          {(mode === 'saldo' || mode === 'keluar') && summary.keluarByCat.length > 0 && (
            <div>
              <h3 className="font-display text-xs font-bold text-slate-700 mb-2">
                {isEn ? 'Cash Outflow Usage by Category' : 'Penggunaan Kas Keluar per Kategori'} (
                {effectiveScope === 'bulan' ? currShort : `${prevShort} – ${currShort}`})
              </h3>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {summary.keluarByCat.map(([cat, info]) =>
                  isPengurus ? (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateLedger('keluar', cat);
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 text-left text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="min-w-0 font-medium text-slate-800 truncate">
                        {translateCategory(cat, lang)}{' '}
                        <span className="text-slate-400">({txUnitLabel(info.count)})</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 font-mono-tabular font-semibold text-red-700 whitespace-nowrap">
                        <span>{formatRupiah(info.total)}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      </span>
                    </button>
                  ) : (
                    <div
                      key={cat}
                      className="flex w-full items-center justify-between gap-2 px-3.5 sm:px-4 py-2.5 text-xs"
                    >
                      <span className="min-w-0 font-medium text-slate-800 truncate">
                        {translateCategory(cat, lang)}{' '}
                        <span className="text-slate-400">({txUnitLabel(info.count)})</span>
                      </span>
                      <span className="shrink-0 font-mono-tabular font-semibold text-red-700 whitespace-nowrap">
                        {formatRupiah(info.total)}
                      </span>
                    </div>
                  ),
                )}
              </div>
            </div>
          )}

          {/* Detailed Transaction List (strictly 2 running months max) */}
          <div>
            <h3 className="font-display text-xs font-bold text-slate-700 mb-2">
              {isEn ? 'Transaction Details' : 'Rincian Transaksi'} (
              {effectiveScope === 'bulan'
                ? currShort
                : isEn
                  ? `2 Running Months: ${prevShort} – ${currShort}`
                  : `2 Bulan Berjalan: ${prevShort} – ${currShort}`}
              )
            </h3>
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                {isEn
                  ? 'No transactions recorded in these 2 running months.'
                  : 'Belum ada transaksi tercatat pada 2 bulan berjalan ini.'}
              </div>
            ) : (
              <div className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {filtered.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-start justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900">{tx.description}</div>
                      <div className="mt-0.5 text-slate-500">
                        <span className="font-mono-tabular">{formatDateId(tx.date, lang)}</span> ·{' '}
                        {translateCategory(tx.category, lang)} · {tx.counterparty}
                      </div>
                    </div>
                    <span
                      className={`font-mono-tabular font-bold whitespace-nowrap shrink-0 ${
                        tx.type === 'masuk' ? 'text-teal-700' : 'text-red-700'
                      }`}
                    >
                      {tx.type === 'masuk' ? '+' : '-'} {formatRupiah(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4">
            {isPengurus && (mode === 'saldo' || mode === 'masuk') && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateLedger('masuk');
                }}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                {isEn ? 'Open Cash Inflow Ledger' : 'Buka Buku Kas Masuk'}
              </button>
            )}
            {isPengurus && (mode === 'saldo' || mode === 'keluar') && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateLedger('keluar');
                }}
                className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                {isEn ? 'Open Cash Outflow Ledger' : 'Buka Buku Kas Keluar'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              {isEn ? 'Close' : 'Tutup'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
