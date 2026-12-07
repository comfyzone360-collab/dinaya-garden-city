import { ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import type { AppLang } from '../lib/format.ts';
import type { PublicAppState } from '../types.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface SpreadsheetModalProps {
  open: boolean;
  onClose: () => void;
  state: PublicAppState;
  googleEmail: string | null;
  hasGoogleToken: boolean;
  lang: AppLang;
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
}

export function SpreadsheetModal({
  open,
  onClose,
  state,
  googleEmail,
  hasGoogleToken,
  lang,
  onGoogleLogin,
  onGoogleLogout,
}: SpreadsheetModalProps) {
  const [authBusy, setAuthBusy] = useState(false);
  const [localError, setLocalError] = useState('');

  if (!open) return null;

  const isEn = lang === 'en';

  const handleLoginClick = async () => {
    setLocalError('');
    setAuthBusy(true);
    try {
      await onGoogleLogin();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to sign in with Google.'
            : 'Gagal masuk dengan Google.',
      );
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
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-md overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="sheet-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {isEn ? 'Admin Sign In' : 'Masuk Admin'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn
                  ? 'Sign in with your committee Google account'
                  : 'Masuk menggunakan akun Google pengurus'}
              </p>
            </div>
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

        <div className="mt-5">
          <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
            <div>
              <div className="text-xs font-semibold text-slate-500">
                {isEn ? 'Committee Google Account' : 'Akun Google Pengurus'}
              </div>
              {hasGoogleToken && googleEmail ? (
                <div className="mt-1 text-sm font-semibold text-slate-900 break-all">
                  {googleEmail}{' '}
                  <span className="font-normal text-teal-700">
                    {state.isPengurus
                      ? isEn
                        ? '· Admin Access Active'
                        : '· Akses Pengurus Aktif'
                      : isEn
                        ? '· Not Registered as Admin'
                        : '· Tidak Terdaftar sebagai Pengurus'}
                  </span>
                </div>
              ) : (
                <div className="mt-1 text-sm text-slate-600">
                  {isEn
                    ? 'Sign in with an authorized Google account to manage cash records & resident dues.'
                    : 'Masuk menggunakan akun Google pengurus untuk mengelola kas & iuran warga.'}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {hasGoogleToken ? (
                <button
                  type="button"
                  onClick={() => void onGoogleLogout()}
                  className="w-full sm:w-auto min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                >
                  {isEn ? 'Sign Out Google Account' : 'Keluar Akun Google'}
                </button>
              ) : (
                <GoogleSignInButton
                  onClick={() => void handleLoginClick()}
                  disabled={authBusy}
                  label={
                    authBusy
                      ? isEn
                        ? 'Connecting...'
                        : 'Menghubungkan...'
                      : 'Sign in with Google'
                  }
                />
              )}
            </div>

            {localError && (
              <p className="text-xs font-medium text-red-600">{localError}</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
