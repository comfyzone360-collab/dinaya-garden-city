import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LogOut,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Tags,
  Trash2,
  UploadCloud,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatTimestampId, type AppLang } from '../lib/format.ts';
import type {
  CommunitySettings,
  PublicAdminUser,
  PublicAppState,
  TransactionType,
} from '../types.ts';

interface SettingsPanelProps {
  state: PublicAppState;
  activeUsername: string | null;
  activeDisplayName: string | null;
  adminUsers: PublicAdminUser[];
  hasEnvAdmin: boolean;
  lang: AppLang;
  onSaveSettings: (nextSettings: Partial<CommunitySettings>) => void;
  onCreateAdminUser: (username: string, displayName: string, password: string) => Promise<void>;
  onChangeAdminPassword: (username: string, password: string) => Promise<void>;
  onDeleteAdminUser: (username: string) => Promise<void>;
  onOpenCategoryManager: (type: TransactionType) => void;
  onPushToSheet: () => Promise<void>;
  onPullFromSheet: () => Promise<void>;
  onAdminLogout: () => Promise<void>;
}

export function SettingsPanel({
  state,
  activeUsername,
  activeDisplayName,
  adminUsers,
  hasEnvAdmin,
  lang,
  onSaveSettings,
  onCreateAdminUser,
  onChangeAdminPassword,
  onDeleteAdminUser,
  onOpenCategoryManager,
  onPushToSheet,
  onPullFromSheet,
  onAdminLogout,
}: SettingsPanelProps) {
  const isEn = lang === 'en';
  const [duesAmount, setDuesAmount] = useState(String(state.settings.monthlyDuesAmount));
  const [treasurerName, setTreasurerName] = useState(state.settings.treasurerName);
  const [bankInfo, setBankInfo] = useState(state.settings.bankInfo);

  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [userBusy, setUserBusy] = useState(false);
  const [userError, setUserError] = useState('');

  const [editingPasswordUser, setEditingPasswordUser] = useState<string | null>(null);
  const [replacementPassword, setReplacementPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState<'push' | 'pull' | null>(null);
  const [syncLocalError, setSyncLocalError] = useState('');

  useEffect(() => {
    setDuesAmount(String(state.settings.monthlyDuesAmount));
    setTreasurerName(state.settings.treasurerName);
    setBankInfo(state.settings.bankInfo);
  }, [
    state.settings.monthlyDuesAmount,
    state.settings.treasurerName,
    state.settings.bankInfo,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Number.parseInt(duesAmount, 10);
    onSaveSettings({
      monthlyDuesAmount:
        Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 150000,
      treasurerName: treasurerName.trim(),
      bankInfo: bankInfo.trim(),
    });
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError('');
    const cleanUser = newUsername.trim();
    if (cleanUser.length < 3) {
      setUserError(
        isEn ? 'Username must be at least 3 characters.' : 'Username minimal 3 karakter.',
      );
      return;
    }
    if (newPassword.length < 6) {
      setUserError(
        isEn ? 'Password must be at least 6 characters.' : 'Password minimal 6 karakter.',
      );
      return;
    }

    setUserBusy(true);
    try {
      await onCreateAdminUser(cleanUser, newDisplayName.trim() || cleanUser, newPassword);
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
    } catch (err) {
      setUserError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to add admin user.'
            : 'Gagal menambah akun pengurus.',
      );
    } finally {
      setUserBusy(false);
    }
  };

  const handleUpdatePassword = async (username: string) => {
    setUserError('');
    if (replacementPassword.length < 6) {
      setUserError(
        isEn ? 'New password must be at least 6 characters.' : 'Password baru minimal 6 karakter.',
      );
      return;
    }
    setPasswordBusy(true);
    try {
      await onChangeAdminPassword(username, replacementPassword);
      setEditingPasswordUser(null);
      setReplacementPassword('');
    } catch (err) {
      setUserError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to update password.'
            : 'Gagal memperbarui password.',
      );
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleManualSync = async (mode: 'push' | 'pull') => {
    setSyncLocalError('');
    setSyncBusy(mode);
    try {
      if (mode === 'push') {
        await onPushToSheet();
      } else {
        await onPullFromSheet();
      }
    } catch (err) {
      setSyncLocalError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Failed to sync with Google Sheets.'
            : 'Gagal sinkronisasi dengan Google Sheets.',
      );
    } finally {
      setSyncBusy(null);
    }
  };

  const activeSyncError = syncLocalError || state.spreadsheet.lastSyncError || '';

  return (
    <div className="space-y-5">
      {/* Main Dues & Treasurer Settings Card */}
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
                ? 'Configure default monthly dues, treasurer name, and payment account info.'
                : 'Atur nominal iuran bulanan default, nama bendahara, dan rekening kas paguyuban.'}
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
                step={1}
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

      {/* Admin Username & Password Management */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex items-start gap-3 border-b border-slate-200 pb-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-slate-900">
              {isEn ? 'Admin Login Accounts' : 'Akun Login Pengurus (User & Password)'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {isEn
                ? 'Add or manage committee usernames and passwords for signing in.'
                : 'Tambah atau kelola username dan password pengurus untuk akses login.'}
            </p>
          </div>
        </div>

        {/* Add new admin user form */}
        <form onSubmit={(e) => void handleAddUser(e)} className="grid gap-3 sm:grid-cols-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Username
            </label>
            <input
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              placeholder={isEn ? 'e.g. evinovita' : 'Contoh: evinovita'}
              required
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              {isEn ? 'Display Name' : 'Nama Pengurus'}
            </label>
            <input
              type="text"
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
              placeholder={isEn ? 'e.g. Ibu Evi' : 'Contoh: Ibu Evi'}
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              Password
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={isEn ? 'Min. 6 characters' : 'Min. 6 karakter'}
              required
              className="mt-1 min-h-[42px] w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-teal-700 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={userBusy}
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>
              {userBusy
                ? isEn
                  ? 'Adding...'
                  : 'Menambah...'
                : isEn
                  ? 'Add Admin'
                  : 'Tambah Akun'}
            </span>
          </button>
        </form>

        {userError && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
            {userError}
          </p>
        )}

        {/* List of admin users */}
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/50">
          {adminUsers.length === 0 ? (
            <div className="px-4 py-4 text-xs text-slate-500">
              {hasEnvAdmin
                ? isEn
                  ? 'Signed in using server environment admin credentials. You can add additional stored accounts above.'
                  : 'Saat ini menggunakan akun admin bawaan server. Anda bisa menambahkan akun tambahan di atas.'
                : isEn
                  ? 'No stored admin users found.'
                  : 'Belum ada daftar akun tersimpan.'}
            </div>
          ) : (
            adminUsers.map((u) => {
              const isSelf = u.username === (activeUsername || state.pengurusEmail);
              const canDelete = !isSelf && (adminUsers.length > 1 || hasEnvAdmin);
              const isEditing = editingPasswordUser === u.username;

              return (
                <div key={u.username} className="p-3.5 sm:px-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {u.displayName || u.username}
                        </span>
                        {isSelf && (
                          <span className="rounded-md bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-800">
                            {isEn ? 'Active' : 'Aktif'}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 font-mono">@{u.username}</div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPasswordUser(isEditing ? null : u.username);
                          setReplacementPassword('');
                          setUserError('');
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Change Password' : 'Ubah Password'}</span>
                      </button>

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void onDeleteAdminUser(u.username)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{isEn ? 'Remove' : 'Hapus'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="password"
                        value={replacementPassword}
                        onChange={(e) => setReplacementPassword(e.target.value)}
                        placeholder={isEn ? 'Enter new password (min. 6)' : 'Password baru (min. 6 karakter)'}
                        className="min-h-[38px] flex-1 min-w-[180px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={passwordBusy}
                        onClick={() => void handleUpdatePassword(u.username)}
                        className="min-h-[38px] rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                      >
                        {passwordBusy
                          ? isEn
                            ? 'Saving...'
                            : 'Menyimpan...'
                          : isEn
                            ? 'Save Password'
                            : 'Simpan Password'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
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
                {activeDisplayName
                  ? `${activeDisplayName} (@${activeUsername || state.pengurusEmail || '-'})`
                  : activeUsername || state.pengurusEmail || '-'}
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void onAdminLogout()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{isEn ? 'Sign Out Admin Session' : 'Keluar Sesi Pengurus'}</span>
            </button>
          </div>
        </section>
      </div>

      {/* Google Sheets Database Sync Card (No URL/ID shown) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <RefreshCw className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                {isEn ? 'Google Sheets Database Sync' : 'Sinkronisasi Database Google Sheets'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {isEn
                  ? 'All residents, dues, cash ledger, settings, and admin accounts sync automatically to Google Sheets.'
                  : 'Seluruh data warga, iuran, kas masuk/keluar, pengaturan, dan akun pengurus tersinkron otomatis ke Google Sheets.'}
              </p>
            </div>
          </div>

          {!activeSyncError && state.spreadsheet.lastSyncedAt && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isEn ? 'Last synced' : 'Sinkron terakhir'}:{' '}
                {formatTimestampId(state.spreadsheet.lastSyncedAt, lang)}
              </span>
            </span>
          )}
        </div>

        {activeSyncError && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="space-y-1">
              <div className="font-semibold">
                {isEn ? 'Google Sheets sync requires action' : 'Sinkronisasi Google Sheets tertunda'}
              </div>
              <div className="text-amber-800">{activeSyncError}</div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={syncBusy !== null}
            onClick={() => void handleManualSync('push')}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <UploadCloud className="h-4 w-4" />
            <span>
              {syncBusy === 'push'
                ? isEn
                  ? 'Sending to Sheets...'
                  : 'Mengirim ke Sheets...'
                : isEn
                  ? `Push All Data (${state.residents.length} Units)`
                  : `Kirim Semua Data ke Sheets (${state.residents.length} Warga)`}
            </span>
          </button>

          <button
            type="button"
            disabled={syncBusy !== null}
            onClick={() => void handleManualSync('pull')}
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${syncBusy === 'pull' ? 'animate-spin' : ''}`} />
            <span>
              {syncBusy === 'pull'
                ? isEn
                  ? 'Pulling from Sheets...'
                  : 'Menarik dari Sheets...'
                : isEn
                  ? 'Pull Latest from Sheets'
                  : 'Tarik Data Terbaru dari Sheets'}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
