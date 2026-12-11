import { AlertCircle, CheckCircle2, Receipt, X } from 'lucide-react';
import { useState } from 'react';
import { formatPeriodLabel, formatRupiah, type AppLang } from '../lib/format.ts';
import type { DuesPayment, Resident } from '../types.ts';

interface BlockDetailModalProps {
  open: boolean;
  blok: string | null;
  selectedPeriod: string;
  residents: Resident[];
  duesPayments: DuesPayment[];
  isPengurus: boolean;
  lang: AppLang;
  onClose: () => void;
  onPayDues: (resident: Resident) => void;
  onOpenInvoice: (resident: Resident) => void;
  onOpenReceipt: (resident: Resident, payment: DuesPayment) => void;
  onOpenFullBlockInIuran: (blok: string) => void;
}

export function BlockDetailModal({
  open,
  blok,
  selectedPeriod,
  residents,
  duesPayments,
  isPengurus,
  lang,
  onClose,
  onPayDues,
  onOpenInvoice,
  onOpenReceipt,
  onOpenFullBlockInIuran,
}: BlockDetailModalProps) {
  const [filter, setFilter] = useState<'semua' | 'belum' | 'lunas'>('semua');

  if (!open || !blok) return null;

  const isEn = lang === 'en';
  const blockResidents = residents.filter((r) => r.isActive && r.blok === blok);
  const paidMap = new Map<string, DuesPayment>();
  for (const d of duesPayments) {
    if (d.period === selectedPeriod) {
      paidMap.set(d.residentId, d);
    }
  }

  const paidCount = blockResidents.filter((r) => paidMap.has(r.id)).length;
  const unpaidCount = blockResidents.length - paidCount;
  const collectedAmount = blockResidents.reduce((sum, r) => {
    const p = paidMap.get(r.id);
    return sum + (p ? p.amount : 0);
  }, 0);

  const visibleList = blockResidents.filter((r) => {
    const isPaid = paidMap.has(r.id);
    if (filter === 'belum') return !isPaid;
    if (filter === 'lunas') return isPaid;
    return true;
  });

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="block-detail-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-xl overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <h2 id="block-detail-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
              {isEn ? `Block ${blok} Details` : `Detail Blok ${blok}`} —{' '}
              {formatPeriodLabel(selectedPeriod, lang)}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {isEn
                ? `${paidCount} Paid · ${unpaidCount} Unpaid · Collected `
                : `${paidCount} Lunas · ${unpaidCount} Belum Bayar · Terkumpul `}
              <span className="font-mono-tabular font-semibold text-teal-700">
                {formatRupiah(collectedAmount)}
              </span>
            </p>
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

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="grid grid-cols-3 w-full sm:inline-flex sm:w-auto rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setFilter('semua')}
              className={`min-w-0 min-h-[36px] rounded-md px-1.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold truncate cursor-pointer ${
                filter === 'semua' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {isEn ? 'All' : 'Semua'} ({blockResidents.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('belum')}
              className={`min-w-0 min-h-[36px] rounded-md px-1.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold truncate cursor-pointer ${
                filter === 'belum' ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
              }`}
            >
              {isEn ? 'Unpaid' : 'Belum'} ({unpaidCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('lunas')}
              className={`min-w-0 min-h-[36px] rounded-md px-1.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold truncate cursor-pointer ${
                filter === 'lunas' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
              }`}
            >
              {isEn ? 'Paid' : 'Lunas'} ({paidCount})
            </button>
          </div>

          {isPengurus && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullBlockInIuran(blok);
              }}
              className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
            >
              {isEn ? 'Open in Dues Page →' : 'Buka di Halaman Iuran →'}
            </button>
          )}
        </div>

        <div className="mt-4 max-h-[48vh] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {visibleList.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {isEn ? 'No residents match this filter.' : 'Tidak ada warga dalam filter ini.'}
            </div>
          ) : (
            visibleList.map((r) => {
              const payment = paidMap.get(r.id);
              return (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-bold text-slate-900">{r.id}</span>
                      <span className="font-medium text-sm text-slate-900 truncate">
                        {r.namaPengontrak || r.namaKonsumen}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      {payment ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-teal-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            {isEn ? 'Paid' : 'Lunas'} ({formatRupiah(payment.amount)})
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                          <AlertCircle className="h-3.5 w-3.5" />
                          <span>{isEn ? 'Unpaid' : 'Belum Bayar'}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {payment ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenReceipt(r, payment);
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Receipt className="h-3.5 w-3.5 text-teal-700" />
                        <span>{isEn ? 'Receipt' : 'Bukti Bayar'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenInvoice(r);
                        }}
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Receipt className="h-3.5 w-3.5 text-slate-500" />
                        <span>{isEn ? 'Invoice' : 'Billing'}</span>
                      </button>
                    )}

                    {isPengurus && !payment && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPayDues(r);
                        }}
                        className="min-h-[38px] rounded-lg bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800 cursor-pointer"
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
