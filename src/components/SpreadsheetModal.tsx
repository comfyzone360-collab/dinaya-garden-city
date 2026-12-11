import { Eye, EyeOff, KeyRound, ShieldCheck, UserPlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fetchAuthStatus } from '../lib/adminAuth.ts';
import type { AppLang } from '../lib/format.ts';
import type { PublicAppState } from '../types.ts';

interface SpreadsheetModalProps {
  open: boolean;
  onClose: () => void;
  state: PublicAppState;
  adminUsername: string | null;
  hasSessionToken: boolean;
  lang: AppLang;
  onCredentialLogin: (username: string, password: string) => Promise<void>;
  onFirstAdminSetup: (
    username: string,
    displayName: string,
    password: string,
  ) => Promise<void>;
  onAdminLogout: () => Promise<void>;
}

export function SpreadsheetModal({
  open,
  onClose,
  state,
  adminUsername,
  hasSessionToken,
  lang,
  onCredentialLogin,
  onFirstAdminSetup,
  onAdminLogout,
}: SpreadsheetModalProps) {
  const isEn = lang === 'en';
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [needsFirstSetup, setNeedsFirstSetup] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!open) return;
    setLocalError('');
    setPassword('');
    setConfirmPassword('');
    if (hasSessionToken) return;

    let cancelled = false;
    setCheckingStatus(true);
    fetchAuthStatus()
      .then((status) => {
        if (!cancelled) {
          setNeedsFirstSetup(!status.hasAdmins);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNeedsFirstSetup(false);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCheckingStatus(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, hasSessionToken]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setLocalError(
        isEn
          ? 'Username and password are required.'
          : 'Username dan password wajib diisi.',
      );
      return;
    }

    if (needsFirstSetup) {
      if (password.length < 6) {
        setLocalError(
          isEn
            ? 'Password must be at least 6 characters.'
            : 'Password minimal 6 karakter.',
        );
        return;
      }
      if (password !== confirmPassword) {
        setLocalError(
          isEn
            ? 'Password confirmation does not match.'
            : 'Konfirmasi password tidak cocok.',
        );
        return;
      }
    }

    setBusy(true);
    try {
      if (needsFirstSetup) {
        await onFirstAdminSetup(cleanUser, displayName.trim() || cleanUser, password);
      } else {
        await onCredentialLogin(cleanUser, password);
      }
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to sign in.'
            : 'Gagal masuk ke sistem.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-x-0 bottom-0 top-[58px] sm:top-[62px] z-40 flex items-end justify-center bg-slate-900/45 p-0 sm:items-center sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheet-modal-title"
    >
      <div className="max-h-[calc(100vh-74px)] sm:max-h-[calc(100vh-86px)] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              {needsFirstSetup && !hasSessionToken ? (
                <UserPlus className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="sheet-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                {hasSessionToken
                  ? isEn
                    ? 'Admin Session'
                    : 'Sesi Admin'
                  : needsFirstSetup
                    ? isEn
                      ? 'Create First Admin'
                      : 'Buat Akun Admin Pertama'
                    : isEn
                      ? 'Admin Sign In'
                      : 'Masuk Admin'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {hasSessionToken
                  ? isEn
                    ? 'Currently signed in to Dinaya Garden City'
                    : 'Sedang masuk sebagai pengurus Dinaya Garden City'
                  : needsFirstSetup
                    ? isEn
                      ? 'Set up the first username & password to manage cash & dues'
                      : 'Buat username & password pertama untuk mengelola kas & iuran'
                    : isEn
                      ? 'Sign in with your admin username and password'
                      : 'Masuk menggunakan username dan password pengurus'}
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

        <div className="mt-5">
          {hasSessionToken && adminUsername ? (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
              <div>
                <div className="text-xs font-semibold text-slate-500">
                  {isEn ? 'Active Admin Account' : 'Akun Pengurus Aktif'}
                </div>
                <div className="mt-1 text-sm font-semibold text-slate-900 break-all">
                  {adminUsername}{' '}
                  <span className="font-normal text-teal-700">
                    {state.isPengurus
                      ? state.pengurusRole === 'pengurus'
                        ? isEn
                          ? '· Pengurus (Input & Edit)'
                          : '· Pengurus (Input & Edit)'
                        : isEn
                          ? '· Admin (Full Access)'
                          : '· Admin (Akses Penuh)'
                      : ''}
                  </span>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void onAdminLogout()}
                  className="w-full sm:w-auto min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                >
                  {isEn ? 'Sign Out' : 'Keluar Sesi'}
                </button>
              </div>
            </section>
          ) : checkingStatus ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
              {isEn ? 'Checking login status...' : 'Memeriksa status akun...'}
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {needsFirstSetup && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs text-teal-900">
                  {isEn
                    ? 'No admin account exists yet. Create your first username & password below; you can add more admin users later inside Settings.'
                    : 'Belum ada akun admin terdaftar. Buat username & password pertama di bawah ini; akun pengurus tambahan bisa dibuat nanti di menu Pengaturan.'}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Username
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={isEn ? 'e.g. bendahara' : 'Contoh: bendahara'}
                  required
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              {needsFirstSetup && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {isEn ? 'Admin Name (Optional)' : 'Nama Pengurus (Opsional)'}
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isEn ? 'e.g. Treasurer' : 'Contoh: Bendahara Paguyuban'}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <div className="relative mt-1">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={needsFirstSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isEn ? 'Enter password' : 'Masukkan password'}
                    required
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 pr-11 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {needsFirstSetup && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {isEn ? 'Confirm Password' : 'Konfirmasi Password'}
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={isEn ? 'Repeat password' : 'Ulangi password'}
                    required
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              )}

              {localError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                  {localError}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                <span>
                  {busy
                    ? isEn
                      ? 'Processing...'
                      : 'Memproses...'
                    : needsFirstSetup
                      ? isEn
                        ? 'Create Admin & Sign In'
                        : 'Buat Akun & Masuk'
                      : isEn
                        ? 'Sign In'
                        : 'Masuk'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
