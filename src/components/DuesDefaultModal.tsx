import { Settings2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatRupiah, type AppLang } from '../lib/format.ts';

const PRESET_AMOUNTS = [100000, 150000, 200000, 250000];

interface DuesDefaultModalProps {
  open: boolean;
  currentDefaultAmount: number;
  lang: AppLang;
  onClose: () => void;
  onSaveDefaultAmount: (nextAmount: number) => void;
}

export function DuesDefaultModal({
  open,
  currentDefaultAmount,
  lang,
  onClose,
  onSaveDefaultAmount,
}: DuesDefaultModalProps) {
  const [amountInput, setAmountInput] = useState(String(currentDefaultAmount));

  useEffect(() => {
    if (open) {
      setAmountInput(String(currentDefaultAmount));
    }
  }, [open, currentDefaultAmount]);

  if (!open) return null;

  const isEn = lang === 'en';
  const parsedAmount = Number.parseInt(amountInput.replace(/[^0-9]/g, ''), 10) || 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedAmount <= 0) return;
    onSaveDefaultAmount(parsedAmount);
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dues-default-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Settings2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="dues-default-title" className="font-display text-lg font-bold text-slate-900">
                {isEn ? 'Set Default Monthly Dues' : 'Atur Default Iuran Bulanan'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn
                  ? 'Applies to new dues payments and billing invoices.'
                  : 'Berlaku untuk input bayar iuran dan tagihan baru.'}
              </p>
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

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="default-dues-input" className="block text-xs font-semibold text-slate-700">
              {isEn ? 'Default Monthly Dues Amount (Rp)' : 'Besaran Default Iuran per Bulan (Rp)'}
            </label>
            <input
              id="default-dues-input"
              type="number"
              min={1000}
              step={1}
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              required
              className="mt-1.5 min-h-[46px] w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono-tabular text-base font-bold text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {PRESET_AMOUNTS.map((preset) => {
              const active = parsedAmount === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmountInput(String(preset))}
                  className={`min-h-[40px] rounded-lg border px-3 py-1.5 font-mono-tabular text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'border-teal-700 bg-teal-50 text-teal-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {formatRupiah(preset)}
                </button>
              );
            })}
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
              disabled={parsedAmount <= 0}
              className="flex-1 sm:flex-initial min-h-[44px] rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Save Default' : 'Simpan Default'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
