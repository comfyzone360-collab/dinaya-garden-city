import { Settings2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTodayIso, type AppLang } from '../lib/format.ts';
import { translateCategory } from '../lib/i18n.ts';
import type { PaymentMethod, TransactionType } from '../types.ts';

interface TransactionModalProps {
  open: boolean;
  initialType: TransactionType;
  kasMasukCategories: string[];
  kasKeluarCategories: string[];
  lang: AppLang;
  onClose: () => void;
  onOpenCategoryManager: (type: TransactionType) => void;
  onSubmit: (payload: {
    type: TransactionType;
    date: string;
    category: string;
    description: string;
    counterparty: string;
    amount: number;
    method: PaymentMethod;
    saveCategory?: boolean;
  }) => void;
}

export function TransactionModal({
  open,
  initialType,
  kasMasukCategories,
  kasKeluarCategories,
  lang,
  onClose,
  onOpenCategoryManager,
  onSubmit,
}: TransactionModalProps) {
  const isEn = lang === 'en';
  const [type, setType] = useState<TransactionType>(initialType);
  const [date, setDate] = useState(getTodayIso());
  const [useManualCategory, setUseManualCategory] = useState(false);
  const [category, setCategory] = useState<string>('');
  const [manualCategory, setManualCategory] = useState<string>('');
  const [saveCategory, setSaveCategory] = useState(true);
  const [counterparty, setCounterparty] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Transfer');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      const list = initialType === 'masuk' ? kasMasukCategories : kasKeluarCategories;
      const defaultCat =
        initialType === 'masuk'
          ? list[1] ?? list[0] ?? 'Saldo Awal Kas'
          : list[0] ?? 'Keamanan & Satpam';
      setType(initialType);
      setDate(getTodayIso());
      setUseManualCategory(false);
      setCategory(defaultCat);
      setManualCategory('');
      setSaveCategory(true);
      setCounterparty('');
      setDescription('');
      setAmount('');
      setMethod('Transfer');
      setError('');
    }
  }, [open, initialType, kasMasukCategories, kasKeluarCategories]);

  if (!open) return null;

  const categories = type === 'masuk' ? kasMasukCategories : kasKeluarCategories;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const list = nextType === 'masuk' ? kasMasukCategories : kasKeluarCategories;
    setCategory(
      nextType === 'masuk'
        ? list[1] ?? list[0] ?? 'Saldo Awal Kas'
        : list[0] ?? 'Keamanan & Satpam',
    );
    setUseManualCategory(false);
    setManualCategory('');
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenCategory = (useManualCategory ? manualCategory : category).trim();
    const numAmount = Number.parseInt(amount.replace(/[^0-9]/g, ''), 10);
    if (!date || !chosenCategory || !description.trim() || !Number.isFinite(numAmount) || numAmount <= 0) {
      setError(
        isEn
          ? 'Please complete a valid date, category, description, and amount.'
          : 'Mohon lengkapi tanggal, kategori, keterangan, dan nominal yang valid.',
      );
      return;
    }
    onSubmit({
      type,
      date,
      category: chosenCategory,
      description: description.trim(),
      counterparty: counterparty.trim(),
      amount: numAmount,
      method,
      saveCategory: useManualCategory && saveCategory,
    });
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-lg overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <h2 id="tx-modal-title" className="font-display text-lg font-bold text-slate-900">
            {isEn ? 'Record Cash Transaction' : 'Catat Transaksi Kas'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Tutup'}
            className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleTypeChange('masuk')}
              className={`min-h-[42px] rounded-md px-2 sm:px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                type === 'masuk'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isEn ? 'Cash Inflow' : 'Uang Kas Masuk'}
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('keluar')}
              className={`min-h-[42px] rounded-md px-2 sm:px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                type === 'keluar'
                  ? 'bg-white text-red-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isEn ? 'Cash Outflow' : 'Uang Kas Keluar'}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700">
                {isEn ? 'Date' : 'Tanggal'}
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                className="mt-1 min-h-[44px] w-full max-w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-medium text-slate-700">
                {isEn ? 'Method' : 'Metode'}
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                <option value="Transfer">{isEn ? 'Bank Transfer / QRIS' : 'Transfer Bank / QRIS'}</option>
                <option value="Tunai">{isEn ? 'Cash' : 'Tunai / Cash'}</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-medium text-slate-700">
                {isEn ? 'Category' : 'Kategori'}
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setUseManualCategory((v) => !v)}
                  className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                >
                  {useManualCategory
                    ? isEn
                      ? 'Choose from List'
                      : 'Pilih dari Daftar'
                    : isEn
                      ? 'Type Custom Category'
                      : 'Ketik Kategori Manual'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCategoryManager(type);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Manage' : 'Kelola'}</span>
                </button>
              </div>
            </div>

            {useManualCategory ? (
              <div className="mt-1 space-y-2">
                <input
                  type="text"
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Type new category name (e.g., Park Light Repair)'
                      : 'Ketik nama kategori baru (mis. Perbaikan Lampu Taman)'
                  }
                  required
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={saveCategory}
                    onChange={(e) => setSaveCategory(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-700"
                  />
                  <span>
                    {isEn
                      ? 'Save this category to the dropdown list'
                      : 'Simpan kategori ini ke daftar pilihan'}
                  </span>
                </label>
              </div>
            ) : (
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {translateCategory(cat, lang)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {type === 'masuk'
                ? isEn
                  ? 'Funding Source / Depositor'
                  : 'Sumber Dana / Penyetor'
                : isEn
                  ? 'Recipient / Vendor'
                  : 'Penerima / Vendor'}
            </label>
            <input
              type="text"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder={
                type === 'masuk'
                  ? isEn
                    ? 'Example: Block C Donor / Previous Period Cash'
                    : 'Contoh: Donatur Blok C / Kas Periode Lalu'
                  : isEn
                    ? 'Example: Sanitation Worker / Utility / Security'
                    : 'Contoh: Petugas Kebersihan / PLN / Pak Satpam'
              }
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {isEn ? 'Amount (Rp)' : 'Nominal (Rp)'}
            </label>
            <input
              type="number"
              min={1}
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={isEn ? 'Example: 250000' : 'Contoh: 250000'}
              required
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {isEn ? 'Description' : 'Keterangan Rinci'}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                type === 'masuk'
                  ? isEn
                    ? 'Example: Opening community cash balance as of December 2026'
                    : 'Contoh: Saldo awal kas paguyuban per Desember 2026'
                  : isEn
                    ? 'Example: Week 1 garbage collection service payment'
                    : 'Contoh: Pembayaran jasa angkut sampah minggu ke-1'
              }
              required
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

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
              className={`flex-1 sm:flex-initial min-h-[44px] rounded-lg px-4 py-2 text-sm font-semibold text-white whitespace-nowrap cursor-pointer ${
                type === 'masuk'
                  ? 'bg-teal-700 hover:bg-teal-800'
                  : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              {type === 'masuk'
                ? isEn
                  ? 'Save Cash Inflow'
                  : 'Catat Kas Masuk'
                : isEn
                  ? 'Save Cash Outflow'
                  : 'Catat Kas Keluar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
