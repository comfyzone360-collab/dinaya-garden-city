import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import type { AppLang } from '../lib/format.ts';

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface ConfirmDialogProps {
  state: ConfirmDialogState | null;
  lang: AppLang;
  onClose: () => void;
}

export function ConfirmDialog({ state, lang, onClose }: ConfirmDialogProps) {
  if (!state || !state.open) return null;

  const isDanger = state.tone === 'danger';
  const isEn = lang === 'en';

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-[45] flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                isDanger ? 'bg-red-50 text-red-600' : 'bg-teal-50 text-teal-700'
              }`}
            >
              {isDanger ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h3
                id="confirm-dialog-title"
                className="font-display text-base font-bold text-slate-900 break-words"
              >
                {state.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 break-words">
                {state.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={state.busy}
            aria-label={isEn ? 'Close dialog' : 'Tutup dialog'}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {state.details && state.details.length > 0 && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 space-y-1">
            {state.details.map((line, i) => (
              <div key={i} className="leading-relaxed break-words">
                {line}
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={state.busy}
            className="flex-1 sm:flex-initial min-h-[44px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            {isEn ? 'Cancel' : 'Batal'}
          </button>
          <button
            type="button"
            onClick={() => void state.onConfirm()}
            disabled={state.busy}
            className={`flex-1 sm:flex-initial min-h-[44px] rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-teal-700 hover:bg-teal-800'
            }`}
          >
            {state.busy ? (isEn ? 'Processing...' : 'Memproses...') : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
