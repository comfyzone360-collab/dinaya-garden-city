import { ExternalLink, FileSpreadsheet, RefreshCw, UploadCloud, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CommunitySettings, PublicAppState } from '../types.ts';
import { formatTimestampId } from '../lib/format.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface SpreadsheetModalProps {
  open: boolean;
  onClose: () => void;
  state: PublicAppState;
  googleEmail: string | null;
  hasGoogleToken: boolean;
  allowedEmails: string[];
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  onCreateSpreadsheet: (title: string) => void;
  onConnectSpreadsheet: (urlOrId: string) => void;
  onSyncFromSheet: () => void;
  onPushToSheet: () => void;
  onConnectAppsScript: (appsScriptUrl: string) => void;
  onPullAppsScript: (appsScriptUrl: string) => void;
  onPushAppsScript: (appsScriptUrl: string) => void;
  onSaveSettings: (
    nextSettings: Partial<CommunitySettings>,
    nextAllowedEmails: string[],
  ) => void;
}

export function SpreadsheetModal({
  open,
  onClose,
  state,
  googleEmail,
  hasGoogleToken,
  allowedEmails,
  onGoogleLogin,
  onGoogleLogout,
  onCreateSpreadsheet,
  onConnectSpreadsheet,
  onSyncFromSheet,
  onPushToSheet,
  onConnectAppsScript,
  onPullAppsScript,
  onPushAppsScript,
  onSaveSettings,
}: SpreadsheetModalProps) {
  const [newTitle, setNewTitle] = useState('Database Kas Dinaya Garden City');
  const [existingUrl, setExistingUrl] = useState('');
  const [appsScriptUrl, setAppsScriptUrl] = useState(
    state.spreadsheet.appsScriptUrl ||
      'https://script.google.com/macros/s/AKfycbxywHtl7vMsQgbMeq9AtINDT2v9Un35rDdwIww8YuacINas83secKg6CwLpxIQOEzvS/exec',
  );
  const [duesAmount, setDuesAmount] = useState(String(state.settings.monthlyDuesAmount));
  const [treasurerName, setTreasurerName] = useState(state.settings.treasurerName);
  const [bankInfo, setBankInfo] = useState(state.settings.bankInfo);
  const [emailsText, setEmailsText] = useState(allowedEmails.join(', '));
  const [authBusy, setAuthBusy] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (open) {
      setAppsScriptUrl(
        state.spreadsheet.appsScriptUrl ||
          'https://script.google.com/macros/s/AKfycbxywHtl7vMsQgbMeq9AtINDT2v9Un35rDdwIww8YuacINas83secKg6CwLpxIQOEzvS/exec',
      );
      setDuesAmount(String(state.settings.monthlyDuesAmount));
      setTreasurerName(state.settings.treasurerName);
      setBankInfo(state.settings.bankInfo);
      setEmailsText(allowedEmails.join(', '));
      setLocalError('');
    }
  }, [
    open,
    state.spreadsheet.appsScriptUrl,
    state.settings.monthlyDuesAmount,
    state.settings.treasurerName,
    state.settings.bankInfo,
    allowedEmails,
  ]);

  if (!open) return null;

  const handleLoginClick = async () => {
    setLocalError('');
    setAuthBusy(true);
    try {
      await onGoogleLogin();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Gagal masuk dengan Google.');
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheet-modal-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-2xl overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="sheet-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                Google Spreadsheet & Pengaturan
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* Account Connection */}
          <section className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-slate-500">Akun Google Pengurus</div>
                {hasGoogleToken && googleEmail ? (
                  <div className="mt-1 text-sm font-semibold text-slate-900">
                    {googleEmail}{' '}
                    <span className="font-normal text-teal-700">
                      {state.isPengurus ? '· Akses Pengurus Aktif' : '· Tidak Terdaftar sebagai Pengurus'}
                    </span>
                  </div>
                ) : (
                  <div className="mt-1 text-sm text-slate-600">
                    Belum masuk akun admin.
                  </div>
                )}
              </div>

              {hasGoogleToken ? (
                <button
                  type="button"
                  onClick={() => void onGoogleLogout()}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Keluar Akun Google
                </button>
              ) : (
                <GoogleSignInButton
                  onClick={() => void handleLoginClick()}
                  disabled={authBusy}
                  label={authBusy ? 'Menghubungkan...' : 'Sign in with Google'}
                />
              )}
            </div>
            {localError && (
              <p className="mt-2 text-xs font-medium text-red-600">{localError}</p>
            )}
          </section>

          {/* Current Spreadsheet Status */}
          <section className="space-y-3">
            <h3 className="font-display text-sm font-bold text-slate-900">
              Status Koneksi Google Spreadsheet
            </h3>
            {state.spreadsheet.connected ? (
              <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {state.spreadsheet.title}
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      Dihubungkan oleh {state.spreadsheet.linkedByEmail} · Sinkronisasi terakhir:{' '}
                      <span className="font-mono-tabular">
                        {formatTimestampId(state.spreadsheet.lastSyncedAt)}
                      </span>
                    </div>
                  </div>
                  <a
                    href={state.spreadsheet.spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-50 whitespace-nowrap shrink-0"
                  >
                    <span>Buka Google Sheets</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>

                {state.isPengurus && hasGoogleToken && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={onSyncFromSheet}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-teal-700" />
                      <span>Tarik Data dari Spreadsheet</span>
                    </button>
                    <button
                      type="button"
                      onClick={onPushToSheet}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <UploadCloud className="h-3.5 w-3.5 text-slate-600" />
                      <span>Kirim Ulang Semua ke Spreadsheet</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                Google Spreadsheet belum terhubung.
              </div>
            )}
          </section>

          {/* Connect / Create Spreadsheet (Only when signed in as Pengurus) */}
          {state.isPengurus && hasGoogleToken && (
            <>
              <section className="grid gap-4 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Buat Spreadsheet Baru
                  </h4>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Nama Google Spreadsheet"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => onCreateSpreadsheet(newTitle)}
                    className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                  >
                    Buat Spreadsheet Otomatis
                  </button>
                </div>

                <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Hubungkan Spreadsheet yang Ada
                  </h4>
                  <input
                    type="text"
                    value={existingUrl}
                    onChange={(e) => setExistingUrl(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!existingUrl.trim()}
                    onClick={() => onConnectSpreadsheet(existingUrl)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    Hubungkan Spreadsheet
                  </button>
                </div>
              </section>

              {/* Google Apps Script Web App (/exec) */}
              <section className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                <div>
                  <h4 className="font-display text-sm font-bold text-slate-900">
                    Endpoint Google Apps Script (/exec)
                  </h4>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Pastikan akses deployment Apps Script diatur ke{' '}
                    <span className="font-semibold text-slate-700">Siapa saja (Anyone)</span> agar
                    sinkronisasi langsung berjalan.
                  </p>
                </div>
                <input
                  type="url"
                  value={appsScriptUrl}
                  onChange={(e) => setAppsScriptUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-tabular text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!appsScriptUrl.trim()}
                    onClick={() => onConnectAppsScript(appsScriptUrl.trim())}
                    className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    Hubungkan Apps Script
                  </button>
                  <button
                    type="button"
                    disabled={!appsScriptUrl.trim()}
                    onClick={() => onPullAppsScript(appsScriptUrl.trim())}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-teal-700" />
                    <span>Tarik via Apps Script</span>
                  </button>
                  <button
                    type="button"
                    disabled={!appsScriptUrl.trim()}
                    onClick={() => onPushAppsScript(appsScriptUrl.trim())}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <UploadCloud className="h-3.5 w-3.5 text-slate-600" />
                    <span>Kirim via Apps Script</span>
                  </button>
                </div>
              </section>

              {/* Pengaturan Iuran & Pengurus */}
              <section className="border-t border-slate-200 pt-5 space-y-4">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Pengaturan Iuran & Akses Pengurus
                </h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Nominal Iuran Bulanan (Rp)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={5000}
                      value={duesAmount}
                      onChange={(e) => setDuesAmount(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono-tabular text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Nama Bendahara / Pengurus
                    </label>
                    <input
                      type="text"
                      value={treasurerName}
                      onChange={(e) => setTreasurerName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Info Rekening Pembayaran Kas (Ditampilkan untuk Warga)
                    </label>
                    <input
                      type="text"
                      value={bankInfo}
                      onChange={(e) => setBankInfo(e.target.value)}
                      placeholder="Contoh: BCA 1234567890 a.n. Paguyuban Dinaya Garden City"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Email Pengurus yang Diizinkan Mengedit (Pisahkan dengan koma)
                    </label>
                    <input
                      type="text"
                      value={emailsText}
                      onChange={(e) => setEmailsText(e.target.value)}
                      placeholder="bendahara@gmail.com, ketua@gmail.com"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const parsedAmount = Number.parseInt(duesAmount, 10);
                      const emails = emailsText
                        .split(',')
                        .map((s) => s.trim().toLowerCase())
                        .filter(Boolean);
                      onSaveSettings(
                        {
                          monthlyDuesAmount: Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 150000,
                          treasurerName: treasurerName.trim(),
                          bankInfo: bankInfo.trim(),
                        },
                        emails,
                      );
                    }}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    Simpan Pengaturan
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
