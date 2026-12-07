import { ArrowDownLeft, ArrowRight, ArrowUpRight, Wallet, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CashTransaction } from '../types.ts';
import { formatDateId, formatPeriodLabel, formatRupiah } from '../lib/format.ts';

export type BreakdownMode = 'saldo' | 'masuk' | 'keluar';

interface CashBreakdownModalProps {
  open: boolean;
  mode: BreakdownMode;
  selectedPeriod: string;
  transactions: CashTransaction[];
  isPengurus: boolean;
  onClose: () => void;
  onNavigateLedger: (tab: 'masuk' | 'keluar', category?: string) => void;
}

export function CashBreakdownModal({
  open,
  mode,
  selectedPeriod,
  transactions,
  isPengurus,
  onClose,
  onNavigateLedger,
}: CashBreakdownModalProps) {
  const [scope, setScope] = useState<'bulan' | 'semua'>(mode === 'saldo' ? 'semua' : 'bulan');

  const effectiveScope = mode === 'saldo' ? 'semua' : scope;

  const filtered = useMemo(() => {
    return transactions
      .filter((tx) => {
        if (mode === 'masuk' && tx.type !== 'masuk') return false;
        if (mode === 'keluar' && tx.type !== 'keluar') return false;
        if (effectiveScope === 'bulan' && !tx.date.startsWith(selectedPeriod)) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [transactions, mode, effectiveScope, selectedPeriod]);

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
      saldo: masuk - keluar,
      masukByCat: Array.from(masukCats.entries()).sort((a, b) => b[1].total - a[1].total),
      keluarByCat: Array.from(keluarCats.entries()).sort((a, b) => b[1].total - a[1].total),
    };
  }, [filtered]);

  if (!open) return null;

  const title =
    mode === 'saldo'
      ? 'Rincian Sumber Saldo Kas'
      : mode === 'masuk'
        ? 'Sumber Angka Uang Kas Masuk'
        : 'Sumber Angka Uang Kas Keluar';

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cash-breakdown-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-2xl overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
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
            <div>
              <h2 id="cash-breakdown-title" className="font-display text-lg font-bold text-slate-900">
                {title}
              </h2>
              <p className="text-xs text-slate-500">
                {effectiveScope === 'bulan'
                  ? `Perhitungan periode ${formatPeriodLabel(selectedPeriod)} (${filtered.length} transaksi)`
                  : `Perhitungan akumulasi seluruh waktu (${filtered.length} transaksi)`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-5">
          {mode !== 'saldo' && (
            <div className="inline-flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScope('bulan')}
                className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                  scope === 'bulan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {formatPeriodLabel(selectedPeriod)}
              </button>
              <button
                type="button"
                onClick={() => setScope('semua')}
                className={`min-h-[36px] rounded-md px-3 py-1 text-xs font-semibold cursor-pointer ${
                  scope === 'semua' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Total Semua Waktu
              </button>
            </div>
          )}

          {/* Formula card for Saldo Kas */}
          {mode === 'saldo' ? (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
              <div>
                <div className="text-xs text-slate-500">Total Kas Masuk</div>
                <div className="mt-1 font-mono-tabular text-base font-bold text-teal-800">
                  + {formatRupiah(summary.masuk)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Total Kas Keluar</div>
                <div className="mt-1 font-mono-tabular text-base font-bold text-red-700">
                  - {formatRupiah(summary.keluar)}
                </div>
              </div>
              <div className="border-t pt-2 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4 border-slate-200">
                <div className="text-xs font-medium text-slate-600">Saldo Kas Akhir</div>
                <div className="mt-1 font-mono-tabular text-lg font-bold text-slate-900">
                  {formatRupiah(summary.saldo)}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5">
              <span className="text-xs font-semibold text-slate-600">
                Total {mode === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'} ({filtered.length} catatan)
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

          {/* Category Breakdown */}
          {(mode === 'saldo' || mode === 'masuk') && summary.masukByCat.length > 0 && (
            <div>
              <h3 className="font-display text-xs font-bold text-slate-700 mb-2">
                Sumber Kas Masuk per Kategori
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
                      className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="font-medium text-slate-800">
                        {cat}{' '}
                        <span className="text-slate-400">({info.count} transaksi)</span>
                      </span>
                      <span className="inline-flex items-center gap-2 font-mono-tabular font-semibold text-teal-700">
                        <span>{formatRupiah(info.total)}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      </span>
                    </button>
                  ) : (
                    <div
                      key={cat}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <span className="font-medium text-slate-800">
                        {cat}{' '}
                        <span className="text-slate-400">({info.count} transaksi)</span>
                      </span>
                      <span className="font-mono-tabular font-semibold text-teal-700">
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
                Penggunaan Kas Keluar per Kategori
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
                      className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="font-medium text-slate-800">
                        {cat}{' '}
                        <span className="text-slate-400">({info.count} transaksi)</span>
                      </span>
                      <span className="inline-flex items-center gap-2 font-mono-tabular font-semibold text-red-700">
                        <span>{formatRupiah(info.total)}</span>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      </span>
                    </button>
                  ) : (
                    <div
                      key={cat}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-xs"
                    >
                      <span className="font-medium text-slate-800">
                        {cat}{' '}
                        <span className="text-slate-400">({info.count} transaksi)</span>
                      </span>
                      <span className="font-mono-tabular font-semibold text-red-700">
                        {formatRupiah(info.total)}
                      </span>
                    </div>
                  ),
                )}
              </div>
            </div>
          )}

          {/* Detailed Transaction List */}
          <div>
            <h3 className="font-display text-xs font-bold text-slate-700 mb-2">
              Rincian Transaksi Pembentuk Angka
            </h3>
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                Belum ada transaksi tercatat pada periode ini.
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
                        <span className="font-mono-tabular">{formatDateId(tx.date)}</span> ·{' '}
                        {tx.category} · {tx.counterparty}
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
                Buka Buku Kas Masuk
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
                Buka Buku Kas Keluar
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
