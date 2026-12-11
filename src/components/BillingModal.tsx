import { Check, Copy, FileDown, MessageCircle, X } from 'lucide-react';
import { useState } from 'react';
import {
  buildBillingText,
  buildWhatsAppUrl,
  downloadBillingPdf,
  type BillingPayload,
} from '../lib/billing.ts';
import { formatDateId, formatPeriodLabel, formatRupiah, type AppLang } from '../lib/format.ts';
import { translatePaymentMethod } from '../lib/i18n.ts';

interface BillingModalProps {
  open: boolean;
  payload: BillingPayload | null;
  lang: AppLang;
  onClose: () => void;
}

export function BillingModal({ open, payload, lang, onClose }: BillingModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open || !payload) return null;

  const isEn = lang === 'en';
  const { kind, receiptNo, resident, items, paidAt, method, note, settings } = payload;
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const waUrl = buildWhatsAppUrl(payload, lang);
  const plainText = buildBillingText(payload, lang);

  const handleCopy = () => {
    void navigator.clipboard.writeText(plainText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-[45] flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="billing-modal-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="min-w-0">
            <h2 id="billing-modal-title" className="font-display text-lg font-bold text-slate-900">
              {isEn
                ? kind === 'receipt'
                  ? 'Dues Payment Receipt'
                  : 'Dues Billing Invoice'
                : kind === 'receipt'
                  ? 'Bukti Bayar Iuran (Kuitansi)'
                  : 'Billing Tagihan Iuran'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 break-all">
              No. {receiptNo} · Unit {resident.id}
            </p>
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

        {/* Receipt Preview Card */}
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          <div className="flex items-center justify-between gap-2 bg-[#122320] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/logo-dinaya.png"
                alt="Logo Dinaya Garden City"
                className="h-9 w-9 shrink-0 rounded-md object-cover border border-[#C6A562]/40"
              />
              <div className="min-w-0">
                <div className="font-display text-xs font-bold tracking-wide text-[#C6A562] truncate">
                  {settings.communityName.toUpperCase()}
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {isEn
                    ? kind === 'receipt'
                      ? 'Official Paid Receipt'
                      : 'Dues Invoice Details'
                    : kind === 'receipt'
                      ? 'Kuitansi Resmi Lunas'
                      : 'Rincian Tagihan Iuran'}
                </div>
              </div>
            </div>
            <span className="font-mono-tabular text-[11px] font-semibold text-slate-200 shrink-0">
              {resident.id}
            </span>
          </div>

          <div className="p-4 space-y-3 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 shrink-0">{isEn ? 'Resident Name' : 'Nama Warga'}</span>
              <span className="min-w-0 text-right font-semibold text-slate-900 break-words">
                {resident.namaPengontrak || resident.namaKonsumen}
              </span>
            </div>
            {kind === 'receipt' && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500 shrink-0">
                  {isEn ? 'Paid Date & Method' : 'Tgl Bayar & Metode'}
                </span>
                <span className="min-w-0 text-right font-mono-tabular font-medium text-slate-800 break-words">
                  {formatDateId(paidAt ?? '', lang)} ·{' '}
                  {translatePaymentMethod(method ?? 'Transfer', lang)}
                </span>
              </div>
            )}

            <div className="border-t border-slate-200 pt-2.5 space-y-1.5">
              {items.map((item) => (
                <div key={item.period} className="flex justify-between">
                  <span className="text-slate-700">{formatPeriodLabel(item.period, lang)}</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {formatRupiah(item.amount)}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-2.5">
              <span className="font-semibold text-slate-800">
                {isEn
                  ? kind === 'receipt'
                    ? 'Total Paid'
                    : 'Total Due'
                  : kind === 'receipt'
                    ? 'Total Dibayar'
                    : 'Total Tagihan'}
              </span>
              <span
                className={`font-mono-tabular text-base font-bold ${
                  kind === 'receipt' ? 'text-teal-700' : 'text-red-700'
                }`}
              >
                {formatRupiah(total)}
              </span>
            </div>

            {note && (
              <div className="text-[11px] text-slate-500">
                {isEn ? 'Note' : 'Catatan'}: {note}
              </div>
            )}
            {kind === 'invoice' && settings.bankInfo && (
              <div className="rounded-lg bg-white border border-slate-200 p-2.5 text-[11px] text-slate-700">
                {isEn ? 'Transfer Account' : 'Rekening Transfer'}: <strong>{settings.bankInfo}</strong>
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons (>= 44px touch targets) */}
        <div className="mt-5 space-y-2.5">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#15803D]"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{isEn ? 'Send via WhatsApp' : 'Kirim via WhatsApp'}</span>
          </a>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => downloadBillingPdf(payload, lang)}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <FileDown className="h-4 w-4 text-teal-700" />
              <span>{isEn ? 'Download PDF' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-teal-700" />
                  <span>{isEn ? 'Copied' : 'Tersalin'}</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-slate-600" />
                  <span>{isEn ? 'Copy Text' : 'Salin Teks'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
