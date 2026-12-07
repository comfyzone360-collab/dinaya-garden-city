import { LogOut, Settings2, ShieldCheck, Tags } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppLang } from '../lib/format.ts';
import type { CommunitySettings, PublicAppState, TransactionType } from '../types.ts';

interface SettingsPanelProps {
  state: PublicAppState;
  googleEmail: string | null;
  allowedEmails: string[];
  lang: AppLang;
  onSaveSettings: (
    nextSettings: Partial<CommunitySettings>,
    nextAllowedEmails: string[],
  ) => void;
  onOpenCategoryManager: (type: TransactionType) => void;
  onGoogleLogout: () => Promise<void>;
}

export function SettingsPanel({
  state,
  googleEmail,
  allowedEmails,
  lang,
  onSaveSettings,
  onOpenCategoryManager,
  onGoogleLogout,
}: SettingsPanelProps) {
  const isEn = lang === 'en';
  const [duesAmount, setDuesAmount] = useState(String(state.settings.monthlyDuesAmount));
  const [treasurerName, setTreasurerName] = useState(state.settings.treasurerName);
  const [bankInfo, setBankInfo] = useState(state.settings.bankInfo);
  const [emailsText, setEmailsText] = useState(allowedEmails.join(', '));

  useEffect(() => {
    setDuesAmount(String(state.settings.monthlyDuesAmount));
    setTreasurerName(state.settings.treasurerName);
    setBankInfo(state.settings.bankInfo);
    setEmailsText(allowedEmails.join(', '));
  }, [
    state.settings.monthlyDuesAmount,
    state.settings.treasurerName,
    state.settings.bankInfo,
    allowedEmails,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Number.parseInt(duesAmount, 10);
    const emails = emailsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    onSaveSettings(
      {
        monthlyDuesAmount:
          Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 150000,
        treasurerName: treasurerName.trim(),
        bankInfo: bankInfo.trim(),
      },
      emails,
    );
  };

  return (
    <div className="space-y-5">
      {/* Main Dues & Admin Settings Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
        <div className="flex items-start gap-3 border-b border-slate-200 pb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
            <Settings2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
              {isEn ? 'Dues & Treasurer Settings' : 'Pengaturan Iuran & Bendahara'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isEn
                ? 'Configure default monthly dues, payment account info, and authorized admin emails.'
                : 'Atur nominal iuran bulanan default, rekening kas paguyuban, dan daftar email pengurus.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isEn ? 'Default Monthly Dues (Rp)' : 'Nominal Iuran Bulanan (Rp)'}
              </label>
              <input
                type="number"
                min={1000}
                step={5000}
                value={duesAmount}
                onChange={(e) => setDuesAmount(e.target.value)}
                required
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                {isEn ? 'Treasurer / Admin Name' : 'Nama Bendahara / Pengurus'}
              </label>
              <input
                type="text"
                value={treasurerName}
                onChange={(e) => setTreasurerName(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                {isEn
                  ? 'Community Bank Account Info (Shown to Residents)'
                  : 'Info Rekening Pembayaran Kas (Ditampilkan untuk Warga)'}
              </label>
              <input
                type="text"
                value={bankInfo}
                onChange={(e) => setBankInfo(e.target.value)}
                placeholder={
                  isEn
                    ? 'Example: BCA 1234567890 a.n. Paguyuban Dinaya Garden City'
                    : 'Contoh: BCA 1234567890 a.n. Paguyuban Dinaya Garden City'
                }
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                {isEn
                  ? 'Authorized Admin Emails (Comma-separated)'
                  : 'Email Pengurus yang Diizinkan Mengedit (Pisahkan dengan koma)'}
              </label>
              <input
                type="text"
                value={emailsText}
                onChange={(e) => setEmailsText(e.target.value)}
                placeholder="bendahara@gmail.com, ketua@gmail.com"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Save Settings' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        {/* Category Management Shortcut */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
              <Tags className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {isEn ? 'Cash Categories' : 'Kategori Kas Masuk & Keluar'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn
                  ? `${state.settings.kasMasukCategories.length} inflow categories · ${state.settings.kasKeluarCategories.length} outflow categories`
                  : `${state.settings.kasMasukCategories.length} kategori masuk · ${state.settings.kasKeluarCategories.length} kategori keluar`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenCategoryManager('masuk')}
              className="min-h-[40px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Manage Inflow' : 'Kelola Kas Masuk'}
            </button>
            <button
              type="button"
              onClick={() => onOpenCategoryManager('keluar')}
              className="min-h-[40px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              {isEn ? 'Manage Outflow' : 'Kelola Kas Keluar'}
            </button>
          </div>
        </section>

        {/* Active Admin Session Card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#122320] text-[#E8D5A7]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {isEn ? 'Active Admin Account' : 'Akun Pengurus Aktif'}
              </h3>
              <p className="mt-0.5 text-xs font-medium text-slate-700 truncate">
                {googleEmail || state.pengurusEmail || '-'}
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void onGoogleLogout()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{isEn ? 'Sign Out Google Account' : 'Keluar Akun Google'}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
