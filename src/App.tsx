import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  Plus,
  Receipt,
  Search,
  Settings,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BillingModal } from './components/BillingModal.tsx';
import { BlockDetailModal } from './components/BlockDetailModal.tsx';
import { CashBreakdownModal, type BreakdownMode } from './components/CashBreakdownModal.tsx';
import { CategoryManagerModal } from './components/CategoryManagerModal.tsx';
import { ConfirmDialog, type ConfirmDialogState } from './components/ConfirmDialog.tsx';
import { DuesDefaultModal } from './components/DuesDefaultModal.tsx';
import {
  DuesNotificationModal,
  type ArrearsNotificationItem,
} from './components/DuesNotificationModal.tsx';
import { BILLING_START_PERIOD, DuesPayModal } from './components/DuesPayModal.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton.tsx';
import { ResidentModal } from './components/ResidentModal.tsx';
import { SettingsPanel } from './components/SettingsPanel.tsx';
import { SpreadsheetModal } from './components/SpreadsheetModal.tsx';
import { TransactionModal } from './components/TransactionModal.tsx';
import type { BillingPayload } from './lib/billing.ts';
import {
  downloadCsv,
  formatDateId,
  formatPeriodLabel,
  formatRupiah,
  formatTimestampId,
  getCurrentPeriod,
  getShortMonthLabel,
  shiftPeriod,
  type AppLang,
} from './lib/format.ts';
import {
  clearCachedAccessToken,
  getCachedAccessToken,
  loginWithCredentials,
  logoutAdminSession,
  setupFirstAdmin,
  type AdminSessionUser,
} from './lib/adminAuth.ts';
import {
  getAuditActionLabel,
  getAuditEntityLabel,
  getInitialLang,
  translateCategory,
  translateHouseStatus,
  translatePaymentMethod,
} from './lib/i18n.ts';
import {
  KAS_KELUAR_CATEGORIES,
  KAS_MASUK_CATEGORIES,
  type AuditEntity,
  type CommunitySettings,
  type DuesPayment,
  type PaymentMethod,
  type PublicAdminUser,
  type PublicAppState,
  type Resident,
  type TransactionType,
  type UserRole,
} from './types.ts';

type NavTab = 'ringkasan' | 'iuran' | 'masuk' | 'keluar' | 'warga' | 'histori' | 'pengaturan';
type DuesFilter = 'belum' | 'semua' | 'lunas';

const EMPTY_STATE: PublicAppState = {
  residents: [],
  duesPayments: [],
  transactions: [],
  auditLogs: [],
  settings: {
    communityName: 'Dinaya Garden City',
    monthlyDuesAmount: 150000,
    treasurerName: 'Bendahara Paguyuban',
    bankInfo: '',
    kasMasukCategories: [...KAS_MASUK_CATEGORIES],
    kasKeluarCategories: [...KAS_KELUAR_CATEGORIES],
    updatedAt: '',
  },
  spreadsheet: {
    connected: false,
    spreadsheetId: '',
    spreadsheetUrl: '',
    title: '',
    lastSyncedAt: '',
    linkedByEmail: '',
    lastSyncError: '',
  },
  isPengurus: false,
  pengurusEmail: null,
  pengurusRole: null,
};

export default function App() {
  const [lang, setLang] = useState<AppLang>(getInitialLang);
  const isEn = lang === 'en';

  const [appState, setAppState] = useState<PublicAppState>(EMPTY_STATE);
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  const [activeTab, setActiveTab] = useState<NavTab>('ringkasan');
  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => {
    const current = getCurrentPeriod();
    return current < BILLING_START_PERIOD ? BILLING_START_PERIOD : current;
  });
  const [duesFilter, setDuesFilter] = useState<DuesFilter>('belum');
  const [duesViewMode, setDuesViewMode] = useState<'bulanan' | 'tahunan'>('bulanan');
  const [selectedBlock, setSelectedBlock] = useState<string>('SEMUA');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [txPeriodFilter, setTxPeriodFilter] = useState<'bulan' | 'semua'>('bulan');
  const [txCategoryFilter, setTxCategoryFilter] = useState<string>('SEMUA');
  const [historyEntityFilter, setHistoryEntityFilter] = useState<'SEMUA' | AuditEntity>('SEMUA');

  const blockScrollRef = useRef<HTMLDivElement | null>(null);

  // Auth state (in-memory token only)
  const [adminUser, setAdminUser] = useState<AdminSessionUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [adminUsers, setAdminUsers] = useState<PublicAdminUser[]>([]);
  const [hasEnvAdmin, setHasEnvAdmin] = useState(false);

  const isAdmin = appState.isPengurus && appState.pengurusRole === 'admin';

  // Modals
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalType, setTxModalType] = useState<TransactionType>('masuk');
  const [catManager, setCatManager] = useState<{ open: boolean; type: TransactionType }>({
    open: false,
    type: 'masuk',
  });
  const [duesPayTarget, setDuesPayTarget] = useState<Resident | null>(null);
  const [duesPayInitialMonths, setDuesPayInitialMonths] = useState<number>(1);
  const [duesDefaultModalOpen, setDuesDefaultModalOpen] = useState(false);
  const [notificationModalOpen, setNotificationModalOpen] = useState(false);
  const [notifBannerDismissed, setNotifBannerDismissed] = useState(false);
  const [billingModalPayload, setBillingModalPayload] = useState<BillingPayload | null>(null);
  const [cashBreakdown, setCashBreakdown] = useState<{ open: boolean; mode: BreakdownMode }>({
    open: false,
    mode: 'saldo',
  });
  const [selectedBlockModal, setSelectedBlockModal] = useState<string | null>(null);
  const [residentModal, setResidentModal] = useState<{
    open: boolean;
    mode: 'view' | 'edit' | 'create';
    resident: Resident | null;
  }>({ open: false, mode: 'view', resident: null });
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem('dinaya_lang', lang);
    } catch {
      // ignore storage errors
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? '' : prev));
    }, 4000);
  }, []);

  const fetchState = useCallback(async (overrideToken?: string | null) => {
    const token = overrideToken !== undefined ? overrideToken : getCachedAccessToken();
    try {
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/state', { headers });
      if (!res.ok) {
        throw new Error(
          lang === 'en' ? 'Failed to load application data.' : 'Gagal memuat data aplikasi.',
        );
      }
      const data = (await res.json()) as PublicAppState;
      setAppState(data);
      setBannerError('');
    } catch (err) {
      setBannerError(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Failed to connect to server.'
            : 'Gagal terhubung ke server.',
      );
    } finally {
      setLoading(false);
    }
  }, [lang]);

  const fetchPengurusMeta = useCallback(async (token: string) => {
    try {
      const res = await fetch('/api/pengurus/meta', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = (await res.json()) as {
          role?: UserRole;
          adminUsers?: PublicAdminUser[];
          hasEnvAdmin?: boolean;
        };
        if (data.role) {
          setAdminUser((prev) => (prev ? { ...prev, role: data.role as UserRole } : prev));
        }
        setAdminUsers(data.role === 'admin' ? data.adminUsers ?? [] : []);
        setHasEnvAdmin(Boolean(data.hasEnvAdmin));
      }
    } catch {
      // ignore meta error
    }
  }, []);

  useEffect(() => {
    void fetchState(null);
  }, [fetchState]);

  useEffect(() => {
    if (!appState.isPengurus && activeTab !== 'ringkasan') {
      setActiveTab('ringkasan');
    }
  }, [appState.isPengurus, activeTab]);

  useEffect(() => {
    const source = new EventSource('/api/stream');
    source.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as { type?: string };
        if (parsed.type === 'state_changed') {
          void fetchState();
        }
      } catch {
        // ignore keepalive
      }
    };
    return () => {
      source.close();
    };
  }, [fetchState]);

  const apiMutate = useCallback(
    async <T,>(url: string, method: string, body?: unknown): Promise<T> => {
      const token = getCachedAccessToken() ?? accessToken;
      if (!token) {
        throw new Error(
          isEn
            ? 'Please sign in as an admin first.'
            : 'Silakan masuk menggunakan akun admin terlebih dahulu.',
        );
      }
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json()) as T & { error?: string; code?: string };
      if (!res.ok) {
        if (res.status === 401) {
          clearCachedAccessToken();
          setAccessToken(null);
        }
        throw new Error(
          json.error ||
            (isEn
              ? 'An error occurred while saving data.'
              : 'Terjadi kesalahan saat menyimpan data.'),
        );
      }
      return json;
    },
    [accessToken, isEn],
  );

  const handleCredentialLogin = async (username: string, password: string) => {
    const result = await loginWithCredentials({ username, password });
    setAdminUser(result.user);
    setAccessToken(result.token);
    setAppState(result.state);
    await fetchPengurusMeta(result.token);
    setLoginModalOpen(false);
    setActiveTab('ringkasan');
    showToast(
      isEn ? `Signed in as ${result.user.username}` : `Masuk sebagai ${result.user.username}`,
    );
  };

  const handleFirstAdminSetup = async (
    username: string,
    displayName: string,
    password: string,
  ) => {
    const result = await setupFirstAdmin({ username, displayName, password });
    setAdminUser(result.user);
    setAccessToken(result.token);
    setAppState(result.state);
    setAdminUsers(result.adminUsers ?? []);
    setLoginModalOpen(false);
    setActiveTab('ringkasan');
    showToast(
      isEn
        ? `Admin account ${result.user.username} created and signed in`
        : `Akun admin ${result.user.username} berhasil dibuat`,
    );
  };

  const handleAdminLogout = async () => {
    logoutAdminSession();
    setAdminUser(null);
    setAccessToken(null);
    setAdminUsers([]);
    setHasEnvAdmin(false);
    setLoginModalOpen(false);
    setActiveTab('ringkasan');
    await fetchState(null);
    showToast(isEn ? 'Signed out from admin session.' : 'Keluar dari sesi pengurus.');
  };

  // Derived data
  const blocks = useMemo(() => {
    const set = new Set<string>();
    for (const r of appState.residents) {
      if (r.blok) set.add(r.blok);
    }
    return Array.from(set).sort();
  }, [appState.residents]);

  const activeResidents = useMemo(
    () => appState.residents.filter((r) => r.isActive),
    [appState.residents],
  );

  const paidMapForPeriod = useMemo(() => {
    const map = new Map<string, DuesPayment>();
    for (const d of appState.duesPayments) {
      if (d.period === selectedPeriod) {
        map.set(d.residentId, d);
      }
    }
    return map;
  }, [appState.duesPayments, selectedPeriod]);

  const unpaidResidentsForPeriod = useMemo(
    () => activeResidents.filter((r) => !paidMapForPeriod.has(r.id)),
    [activeResidents, paidMapForPeriod],
  );

  const paidResidentsForPeriod = useMemo(
    () => activeResidents.filter((r) => paidMapForPeriod.has(r.id)),
    [activeResidents, paidMapForPeriod],
  );

  const financials = useMemo(() => {
    let totalMasuk = 0;
    let totalKeluar = 0;
    let monthMasuk = 0;
    let monthKeluar = 0;

    for (const tx of appState.transactions) {
      const txPeriod = tx.date.slice(0, 7);
      const inSelectedMonth = txPeriod === selectedPeriod;
      if (tx.type === 'masuk') {
        totalMasuk += tx.amount;
        if (inSelectedMonth) monthMasuk += tx.amount;
      } else {
        totalKeluar += tx.amount;
        if (inSelectedMonth) monthKeluar += tx.amount;
      }
    }

    return {
      saldoKas: totalMasuk - totalKeluar,
      totalMasuk,
      totalKeluar,
      monthMasuk,
      monthKeluar,
    };
  }, [appState.transactions, selectedPeriod]);

  const blockStats = useMemo(() => {
    return blocks.map((blok) => {
      const list = activeResidents.filter((r) => r.blok === blok);
      const lunas = list.filter((r) => paidMapForPeriod.has(r.id)).length;
      return {
        blok,
        total: list.length,
        lunas,
        belum: list.length - lunas,
      };
    });
  }, [blocks, activeResidents, paidMapForPeriod]);

  const filteredDuesResidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeResidents.filter((r) => {
      if (selectedBlock !== 'SEMUA' && r.blok !== selectedBlock) return false;
      const isPaid = paidMapForPeriod.has(r.id);
      if (duesFilter === 'belum' && isPaid) return false;
      if (duesFilter === 'lunas' && !isPaid) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.namaKonsumen.toLowerCase().includes(q) ||
        r.namaPasangan.toLowerCase().includes(q) ||
        r.namaPengontrak.toLowerCase().includes(q) ||
        `${r.blok}${r.noRumah}`.toLowerCase().includes(q)
      );
    });
  }, [activeResidents, selectedBlock, duesFilter, searchQuery, paidMapForPeriod]);

  const filteredDirectoryResidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appState.residents.filter((r) => {
      if (selectedBlock !== 'SEMUA' && r.blok !== selectedBlock) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.namaKonsumen.toLowerCase().includes(q) ||
        r.namaPasangan.toLowerCase().includes(q) ||
        r.namaPengontrak.toLowerCase().includes(q) ||
        r.statusRumah.toLowerCase().includes(q)
      );
    });
  }, [appState.residents, selectedBlock, searchQuery]);

  const availableTxCategories = useMemo(() => {
    const base =
      activeTab === 'masuk'
        ? appState.settings.kasMasukCategories
        : appState.settings.kasKeluarCategories;
    const set = new Set<string>(base);
    for (const tx of appState.transactions) {
      if ((activeTab === 'masuk' && tx.type === 'masuk') || (activeTab === 'keluar' && tx.type === 'keluar')) {
        if (tx.category) set.add(tx.category);
      }
    }
    return Array.from(set);
  }, [activeTab, appState.settings.kasMasukCategories, appState.settings.kasKeluarCategories, appState.transactions]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const targetType: TransactionType | null =
      activeTab === 'masuk' ? 'masuk' : activeTab === 'keluar' ? 'keluar' : null;
    return [...appState.transactions]
      .filter((tx) => {
        if (targetType && tx.type !== targetType) return false;
        if (txPeriodFilter === 'bulan' && !tx.date.startsWith(selectedPeriod)) return false;
        if (txCategoryFilter !== 'SEMUA' && tx.category !== txCategoryFilter) return false;
        if (!q) return true;
        return (
          tx.description.toLowerCase().includes(q) ||
          tx.counterparty.toLowerCase().includes(q) ||
          tx.category.toLowerCase().includes(q) ||
          (tx.residentId ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }, [appState.transactions, activeTab, txPeriodFilter, selectedPeriod, txCategoryFilter, searchQuery]);

  const filteredAuditLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appState.auditLogs.filter((log) => {
      if (historyEntityFilter !== 'SEMUA' && log.entity !== historyEntityFilter) return false;
      if (!q) return true;
      return (
        log.actorEmail.toLowerCase().includes(q) ||
        log.targetId.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [appState.auditLogs, historyEntityFilter, searchQuery]);

  const incomeBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of appState.transactions) {
      if (tx.type !== 'masuk') continue;
      if (txPeriodFilter === 'bulan' && !tx.date.startsWith(selectedPeriod)) continue;
      map.set(tx.category, (map.get(tx.category) ?? 0) + tx.amount);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [appState.transactions, txPeriodFilter, selectedPeriod]);

  const expenseBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of appState.transactions) {
      if (tx.type !== 'keluar') continue;
      if (txPeriodFilter === 'bulan' && !tx.date.startsWith(selectedPeriod)) continue;
      map.set(tx.category, (map.get(tx.category) ?? 0) + tx.amount);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [appState.transactions, txPeriodFilter, selectedPeriod]);

  const selectedYear = Number.parseInt(selectedPeriod.split('-')[0] ?? '2026', 10) || 2026;

  const arrearsNotifications = useMemo<ArrearsNotificationItem[]>(() => {
    const targetPeriod =
      selectedPeriod < BILLING_START_PERIOD ? BILLING_START_PERIOD : selectedPeriod;
    const timeline: string[] = [];
    let cursor = BILLING_START_PERIOD;
    let guard = 0;
    while (cursor <= targetPeriod && guard < 24) {
      timeline.push(cursor);
      cursor = shiftPeriod(cursor, 1);
      guard += 1;
    }

    const paidByResident = new Map<string, Set<string>>();
    for (const d of appState.duesPayments) {
      const set = paidByResident.get(d.residentId) ?? new Set<string>();
      set.add(d.period);
      paidByResident.set(d.residentId, set);
    }

    const result: ArrearsNotificationItem[] = [];
    for (const r of activeResidents) {
      const paidSet = paidByResident.get(r.id);
      const unpaidMonths = timeline.filter((p) => !paidSet?.has(p));
      if (unpaidMonths.length > 0) {
        result.push({
          resident: r,
          unpaidMonths,
          totalDue: unpaidMonths.length * appState.settings.monthlyDuesAmount,
          isOverdueMoreThanOneMonth: unpaidMonths.length > 1,
        });
      }
    }

    return result.sort(
      (a, b) =>
        b.unpaidMonths.length - a.unpaidMonths.length ||
        a.resident.id.localeCompare(b.resident.id),
    );
  }, [activeResidents, appState.duesPayments, appState.settings.monthlyDuesAmount, selectedPeriod]);

  const arrearsMap = useMemo(() => {
    const map = new Map<string, ArrearsNotificationItem>();
    for (const item of arrearsNotifications) {
      map.set(item.resident.id, item);
    }
    return map;
  }, [arrearsNotifications]);

  const overdueMoreThanOneCount = useMemo(
    () => arrearsNotifications.filter((item) => item.isOverdueMoreThanOneMonth).length,
    [arrearsNotifications],
  );

  // Helper to get unpaid months starting strictly from BILLING_START_PERIOD (Desember 2026)
  const getUnpaidMonthsForResident = useCallback(
    (residentId: string): string[] => {
      const paidSet = new Set(
        appState.duesPayments.filter((d) => d.residentId === residentId).map((d) => d.period),
      );
      const targetPeriod =
        selectedPeriod < BILLING_START_PERIOD ? BILLING_START_PERIOD : selectedPeriod;
      const list: string[] = [];
      let cursor = BILLING_START_PERIOD;
      let guard = 0;
      while (cursor <= targetPeriod && guard < 24) {
        if (!paidSet.has(cursor)) list.push(cursor);
        cursor = shiftPeriod(cursor, 1);
        guard += 1;
      }
      return list.length > 0 ? list : [targetPeriod];
    },
    [appState.duesPayments, selectedPeriod],
  );

  // Open Receipt / Billing Modal
  const openReceiptForPayment = (resident: Resident, payment: DuesPayment) => {
    const sameDayPayments = appState.duesPayments
      .filter((d) => d.residentId === resident.id && d.paidAt === payment.paidAt)
      .sort((a, b) => a.period.localeCompare(b.period));
    const items = (sameDayPayments.length > 0 ? sameDayPayments : [payment]).map((p) => ({
      period: p.period,
      amount: p.amount,
    }));
    setBillingModalPayload({
      kind: 'receipt',
      receiptNo: payment.transactionId || payment.id,
      resident,
      items,
      paidAt: payment.paidAt,
      method: payment.method,
      note: payment.note,
      settings: appState.settings,
    });
  };

  const openInvoiceForResident = (resident: Resident) => {
    const unpaidMonths = getUnpaidMonthsForResident(resident.id);
    setBillingModalPayload({
      kind: 'invoice',
      receiptNo: `TAG-${resident.id}-${selectedPeriod}`,
      resident,
      items: unpaidMonths.map((p) => ({
        period: p,
        amount: appState.settings.monthlyDuesAmount,
      })),
      settings: appState.settings,
    });
  };

  // Mutation handlers with mandatory confirmation dialog
  const openConfirm = (config: Omit<ConfirmDialogState, 'open' | 'busy'>) => {
    setConfirmState({
      ...config,
      open: true,
      busy: false,
      onConfirm: async () => {
        setConfirmState((prev) => (prev ? { ...prev, busy: true } : null));
        try {
          await config.onConfirm();
          setConfirmState(null);
        } catch (err) {
          setConfirmState(null);
          setBannerError(
            err instanceof Error
              ? err.message
              : isEn
                ? 'Operation failed.'
                : 'Operasi gagal dijalankan.',
          );
        }
      },
    });
  };

  const handleSaveSettings = (nextSettings: Partial<CommunitySettings>) => {
    openConfirm({
      title: isEn ? 'Save Application Settings?' : 'Simpan Pengaturan Aplikasi?',
      description: isEn
        ? 'Monthly dues amount, treasurer name, and payment bank info will be updated.'
        : 'Nominal iuran bulanan, nama bendahara, dan informasi rekening akan diperbarui.',
      details: [
        `${isEn ? 'Monthly Dues' : 'Iuran Bulanan'}: ${formatRupiah(
          nextSettings.monthlyDuesAmount ?? appState.settings.monthlyDuesAmount,
        )}`,
        `${isEn ? 'Treasurer' : 'Bendahara'}: ${nextSettings.treasurerName || '-'}`,
      ],
      confirmLabel: isEn ? 'Save Settings' : 'Simpan Pengaturan',
      onConfirm: async () => {
        const res = await apiMutate<{ state: PublicAppState }>(
          '/api/settings',
          'PATCH',
          nextSettings,
        );
        setAppState(res.state);
        showToast(isEn ? 'Settings saved successfully.' : 'Pengaturan berhasil disimpan.');
      },
    });
  };

  const handleCreateAdminUser = async (
    username: string,
    displayName: string,
    password: string,
    role: UserRole,
  ) => {
    const res = await apiMutate<{ users: PublicAdminUser[] }>('/api/auth/users', 'POST', {
      username,
      displayName,
      password,
      role,
    });
    setAdminUsers(res.users);
    showToast(
      isEn
        ? `User "${username}" (${role}) added.`
        : `Akun "${username}" (${role === 'admin' ? 'Admin' : 'Pengurus'}) berhasil ditambahkan.`,
    );
  };

  const handleChangeAdminPassword = async (username: string, password: string) => {
    const res = await apiMutate<{ users: PublicAdminUser[] }>(
      `/api/auth/users/${encodeURIComponent(username)}/password`,
      'PATCH',
      { password },
    );
    setAdminUsers(res.users);
    showToast(
      isEn ? `Password updated for "${username}".` : `Password untuk "${username}" diperbarui.`,
    );
  };

  const handleChangeUserRole = async (username: string, role: UserRole) => {
    const res = await apiMutate<{ users: PublicAdminUser[] }>(
      `/api/auth/users/${encodeURIComponent(username)}/role`,
      'PATCH',
      { role },
    );
    setAdminUsers(res.users);
    showToast(
      isEn
        ? `Access role for "${username}" updated to ${role}.`
        : `Hak akses "${username}" diubah menjadi ${role === 'admin' ? 'Admin' : 'Pengurus'}.`,
    );
  };

  const handleDeleteAdminUser = async (username: string) => {
    openConfirm({
      title: isEn ? `Remove Account "${username}"?` : `Hapus Akun "${username}"?`,
      description: isEn
        ? 'This account will no longer be able to sign in.'
        : 'Akun ini tidak lagi dapat digunakan untuk login ke sistem.',
      details: [`Username: ${username}`],
      tone: 'danger',
      confirmLabel: isEn ? 'Remove Account' : 'Hapus Akun',
      onConfirm: async () => {
        const res = await apiMutate<{ users: PublicAdminUser[] }>(
          `/api/auth/users/${encodeURIComponent(username)}`,
          'DELETE',
        );
        setAdminUsers(res.users);
        showToast(isEn ? `Account "${username}" removed.` : `Akun "${username}" dihapus.`);
      },
    });
  };

  const handleSaveCategories = (nextMasuk: string[], nextKeluar: string[]) => {
    setCatManager((prev) => ({ ...prev, open: false }));
    openConfirm({
      title: isEn ? 'Save Category List?' : 'Simpan Daftar Kategori?',
      description: isEn
        ? 'Category options for Cash Inflow and Cash Outflow will be updated.'
        : 'Daftar pilihan kategori untuk Kas Masuk dan Kas Keluar akan diperbarui.',
      details: [
        `${isEn ? 'Inflow Categories' : 'Kategori Kas Masuk'}: ${nextMasuk.length} item`,
        `${isEn ? 'Outflow Categories' : 'Kategori Kas Keluar'}: ${nextKeluar.length} item`,
      ],
      confirmLabel: isEn ? 'Save Categories' : 'Simpan Kategori',
      onConfirm: async () => {
        const res = await apiMutate<{ state: PublicAppState }>('/api/settings', 'PATCH', {
          kasMasukCategories: nextMasuk,
          kasKeluarCategories: nextKeluar,
        });
        setAppState(res.state);
        showToast(
          isEn ? 'Category list updated successfully.' : 'Daftar kategori berhasil diperbarui.',
        );
      },
    });
  };

  const handleSaveDefaultDuesAmount = (nextAmount: number) => {
    setDuesDefaultModalOpen(false);
    openConfirm({
      title: isEn ? 'Update Default Monthly Dues?' : 'Ubah Default Besaran Iuran Bulanan?',
      description: isEn
        ? 'The new default dues amount will apply to future payments and resident invoices.'
        : 'Besaran iuran default baru akan digunakan untuk pencatatan pembayaran dan tagihan warga berikutnya.',
      details: [
        `${isEn ? 'Previous Default' : 'Default Lama'}: ${formatRupiah(appState.settings.monthlyDuesAmount)}/${isEn ? 'mo' : 'bln'}`,
        `${isEn ? 'New Default' : 'Default Baru'}: ${formatRupiah(nextAmount)}/${isEn ? 'mo' : 'bln'}`,
      ],
      confirmLabel: isEn ? 'Save Default Dues' : 'Simpan Default Iuran',
      onConfirm: async () => {
        const res = await apiMutate<{ state: PublicAppState }>(
          '/api/settings',
          'PATCH',
          { monthlyDuesAmount: nextAmount },
        );
        setAppState(res.state);
        showToast(
          isEn
            ? `Default monthly dues updated to ${formatRupiah(nextAmount)}.`
            : `Default iuran bulanan diubah menjadi ${formatRupiah(nextAmount)}.`,
        );
      },
    });
  };

  const handlePayDuesSubmit = (payload: {
    resident: Resident;
    periods: string[];
    amountPerMonth: number;
    paidAt: string;
    method: PaymentMethod;
    note: string;
    saveAsDefault?: boolean;
  }) => {
    setDuesPayTarget(null);
    const total = payload.amountPerMonth * payload.periods.length;
    const details = [
      `Unit: ${payload.resident.id} (${payload.resident.namaPengontrak || payload.resident.namaKonsumen})`,
      `${isEn ? 'Months' : 'Jumlah'}: ${payload.periods.length} ${isEn ? 'mo' : 'bulan'} (${payload.periods
        .map((p) => formatPeriodLabel(p, lang))
        .join(', ')})`,
      `Total: ${formatRupiah(total)} (${translatePaymentMethod(payload.method, lang)})`,
    ];
    if (payload.saveAsDefault) {
      details.push(
        `${isEn ? 'Update default dues' : 'Ubah default iuran'}: ${formatRupiah(payload.amountPerMonth)}/${isEn ? 'mo' : 'bln'}`,
      );
    }
    openConfirm({
      title: isEn ? 'Save Dues Payment?' : 'Simpan Pembayaran Iuran?',
      description: isEn
        ? 'The payment will be recorded in Resident Dues and automatically added to the Cash Inflow ledger. WhatsApp/PDF receipt will be ready afterwards.'
        : 'Pembayaran akan dicatat ke daftar iuran dan otomatis masuk ke buku Kas Masuk. Setelah tersimpan, bukti bayar WhatsApp/PDF akan siap dikirim.',
      details,
      confirmLabel: isEn ? 'Save & Generate Receipt' : 'Simpan & Buat Bukti Bayar',
      onConfirm: async () => {
        const res = await apiMutate<{
          state: PublicAppState;
          createdPayments?: DuesPayment[];
        }>('/api/dues/toggle', 'POST', {
          residentId: payload.resident.id,
          periods: payload.periods,
          action: 'pay',
          amount: payload.amountPerMonth,
          paidAt: payload.paidAt,
          method: payload.method,
          note: payload.note,
        });
        let latestState = res.state;
        if (payload.saveAsDefault) {
          const settingsRes = await apiMutate<{ state: PublicAppState }>(
            '/api/settings',
            'PATCH',
            { monthlyDuesAmount: payload.amountPerMonth },
          );
          latestState = settingsRes.state;
        }
        setAppState(latestState);
        showToast(
          payload.saveAsDefault
            ? isEn
              ? `Payment ${payload.resident.id} (${payload.periods.length} mo) saved & default dues updated.`
              : `Pembayaran ${payload.resident.id} (${payload.periods.length} bln) tersimpan & default iuran diperbarui.`
            : isEn
              ? `Payment ${payload.resident.id} (${payload.periods.length} mo) saved.`
              : `Pembayaran ${payload.resident.id} (${payload.periods.length} bulan) tersimpan.`,
        );
        const created = res.createdPayments ?? [];
        setBillingModalPayload({
          kind: 'receipt',
          receiptNo: created[0]?.transactionId ?? `KW-${payload.resident.id}`,
          resident: payload.resident,
          items: payload.periods.map((p) => ({
            period: p,
            amount: payload.amountPerMonth,
          })),
          paidAt: payload.paidAt,
          method: payload.method,
          note: payload.note,
          settings: latestState.settings,
        });
      },
    });
  };

  const handleUnpayDues = (resident: Resident) => {
    openConfirm({
      title: isEn ? 'Cancel This Month Payment?' : 'Batalkan Pembayaran Bulan Ini?',
      description: isEn
        ? 'The dues status for this period will revert to Unpaid and the linked Cash Inflow entry will be removed.'
        : 'Status pembayaran bulan ini akan dikembalikan menjadi Belum Bayar dan transaksi Kas Masuk terkait akan dihapus.',
      details: [
        `Unit: ${resident.id} (${resident.namaPengontrak || resident.namaKonsumen})`,
        `${isEn ? 'Period' : 'Periode'}: ${formatPeriodLabel(selectedPeriod, lang)}`,
      ],
      confirmLabel: isEn ? 'Cancel Payment' : 'Batalkan Pembayaran',
      tone: 'danger',
      onConfirm: async () => {
        const res = await apiMutate<{ state: PublicAppState }>('/api/dues/toggle', 'POST', {
          residentId: resident.id,
          period: selectedPeriod,
          action: 'unpay',
        });
        setAppState(res.state);
        showToast(
          isEn
            ? `Payment for ${resident.id} (${formatPeriodLabel(selectedPeriod, 'en')}) cancelled.`
            : `Pembayaran ${resident.id} periode ${formatPeriodLabel(selectedPeriod, 'id')} dibatalkan.`,
        );
      },
    });
  };

  const handleAddTransactionSubmit = (payload: {
    type: TransactionType;
    date: string;
    category: string;
    description: string;
    counterparty: string;
    amount: number;
    method: PaymentMethod;
    saveCategory?: boolean;
  }) => {
    setTxModalOpen(false);
    openConfirm({
      title: isEn
        ? `Save ${payload.type === 'masuk' ? 'Cash Inflow' : 'Cash Outflow'}?`
        : `Simpan ${payload.type === 'masuk' ? 'Uang Kas Masuk' : 'Uang Kas Keluar'}?`,
      description: isEn
        ? 'This transaction will be added to the cash ledger and immediately visible to residents.'
        : 'Transaksi ini akan ditambahkan ke buku kas dan langsung terlihat oleh seluruh warga.',
      details: [
        `${isEn ? 'Date' : 'Tanggal'}: ${formatDateId(payload.date, lang)} · ${isEn ? 'Category' : 'Kategori'}: ${translateCategory(payload.category, lang)}`,
        `${isEn ? 'Amount' : 'Nominal'}: ${formatRupiah(payload.amount)} (${translatePaymentMethod(payload.method, lang)})`,
        `${isEn ? 'Description' : 'Keterangan'}: ${payload.description}`,
      ],
      confirmLabel: isEn ? 'Save Transaction' : 'Simpan Transaksi',
      onConfirm: async () => {
        const res = await apiMutate<{ state: PublicAppState }>('/api/transactions', 'POST', payload);
        setAppState(res.state);
        showToast(isEn ? 'Cash transaction recorded.' : 'Transaksi kas berhasil dicatat.');
      },
    });
  };

  const handleDeleteTransaction = (tx: (typeof appState.transactions)[number]) => {
    openConfirm({
      title: isEn ? 'Delete Cash Transaction?' : 'Hapus Catatan Transaksi Kas?',
      description: tx.residentId
        ? isEn
          ? 'This entry is linked to resident dues. Deleting it will revert that resident status to Unpaid.'
          : 'Transaksi ini terhubung dengan iuran warga. Menghapusnya akan mengubah status iuran warga tersebut menjadi Belum Bayar.'
        : isEn
          ? 'This transaction will be permanently deleted from the cash ledger.'
          : 'Transaksi ini akan dihapus permanen dari buku kas.',
      details: [
        `${tx.type === 'masuk' ? (isEn ? 'Cash Inflow' : 'Kas Masuk') : isEn ? 'Cash Outflow' : 'Kas Keluar'} · ${formatDateId(tx.date, lang)}`,
        `${translateCategory(tx.category, lang)} — ${formatRupiah(tx.amount)}`,
        tx.description,
      ],
      confirmLabel: isEn ? 'Delete Transaction' : 'Hapus Transaksi',
      tone: 'danger',
      onConfirm: async () => {
        const res = await apiMutate<{ state: PublicAppState }>(
          `/api/transactions/${encodeURIComponent(tx.id)}`,
          'DELETE',
        );
        setAppState(res.state);
        showToast(isEn ? 'Transaction deleted.' : 'Transaksi berhasil dihapus.');
      },
    });
  };

  const handleSaveResident = (
    mode: 'edit' | 'create',
    payload: Partial<Resident> & { blok: string; noRumah: string; namaKonsumen: string },
  ) => {
    setResidentModal({ open: false, mode: 'view', resident: null });
    openConfirm({
      title:
        mode === 'create'
          ? isEn
            ? 'Add New Resident?'
            : 'Tambah Warga Baru?'
          : isEn
            ? 'Update Resident Data?'
            : 'Perbarui Data Warga?',
      description: isEn
        ? 'Resident unit information will be saved to the community directory.'
        : 'Perubahan data penghuni akan disimpan ke direktori warga.',
      details: [
        `Unit: ${payload.blok}-${payload.noRumah.padStart(2, '0')}`,
        `${isEn ? 'Owner Name' : 'Nama Pemilik'}: ${payload.namaKonsumen}`,
        `${isEn ? 'Occupancy Status' : 'Status Hunian'}: ${translateHouseStatus(payload.statusRumah ?? 'Dihuni Pemilik', lang)}`,
      ],
      confirmLabel: isEn ? 'Save Resident' : 'Simpan Data Warga',
      onConfirm: async () => {
        const url =
          mode === 'create'
            ? '/api/residents'
            : `/api/residents/${encodeURIComponent(payload.id ?? '')}`;
        const method = mode === 'create' ? 'POST' : 'PATCH';
        const res = await apiMutate<{ state: PublicAppState }>(url, method, payload);
        setAppState(res.state);
        showToast(
          mode === 'create'
            ? isEn
              ? 'New resident added.'
              : 'Warga baru berhasil ditambahkan.'
            : isEn
              ? 'Resident data updated.'
              : 'Data warga berhasil diperbarui.',
        );
      },
    });
  };

  const handleCopyPhone = (phone: string, label: string) => {
    if (!phone) return;
    void navigator.clipboard.writeText(phone);
    showToast(
      isEn ? `Phone number for ${label} copied: ${phone}` : `Nomor HP ${label} disalin: ${phone}`,
    );
  };

  const handleExportDuesCsv = () => {
    downloadCsv(
      `Iuran_Dinaya_${selectedPeriod}.csv`,
      isEn
        ? ['Unit', 'Block', 'House_No', 'Owner_Name', 'Occupant', 'Status', 'Amount', 'Paid_Date', 'Method']
        : ['Unit', 'Blok', 'No_Rumah', 'Nama_Pemilik', 'Penghuni', 'Status_Iuran', 'Nominal', 'Tanggal_Bayar', 'Metode'],
      filteredDuesResidents.map((r) => {
        const pay = paidMapForPeriod.get(r.id);
        return [
          r.id,
          r.blok,
          r.noRumah,
          r.namaKonsumen,
          r.namaPengontrak || r.namaKonsumen,
          pay ? (isEn ? 'Paid' : 'Lunas') : isEn ? 'Unpaid' : 'Belum Bayar',
          pay ? pay.amount : 0,
          pay ? pay.paidAt : '-',
          pay ? translatePaymentMethod(pay.method, lang) : '-',
        ];
      }),
    );
  };

  const handleExportTransactionsCsv = (type: TransactionType) => {
    const rows = filteredTransactions.filter((t) => t.type === type);
    downloadCsv(
      `Kas_${type === 'masuk' ? 'Masuk' : 'Keluar'}_Dinaya_${txPeriodFilter === 'bulan' ? selectedPeriod : 'Semua'}.csv`,
      isEn
        ? ['ID', 'Date', 'Category', type === 'masuk' ? 'Source' : 'Recipient', 'Description', 'Amount', 'Method']
        : ['ID', 'Tanggal', 'Kategori', type === 'masuk' ? 'Sumber' : 'Penerima', 'Keterangan', 'Nominal', 'Metode'],
      rows.map((t) => [
        t.id,
        t.date,
        translateCategory(t.category, lang),
        t.counterparty,
        t.description,
        t.amount,
        translatePaymentMethod(t.method, lang),
      ]),
    );
  };

  const handleExportResidentsCsv = () => {
    downloadCsv(
      'Data_Warga_Dinaya_Garden_City.csv',
      isEn
        ? ['No', 'Unit', 'Block', 'House_No', 'Owner_Name', 'Spouse', 'House_Status', 'Tenant_Name']
        : ['No', 'Unit', 'Blok', 'No_Rumah', 'Nama_Pemilik', 'Nama_Pasangan', 'Status_Rumah', 'Nama_Pengontrak'],
      filteredDirectoryResidents.map((r) => [
        r.no,
        r.id,
        r.blok,
        r.noRumah,
        r.namaKonsumen,
        r.namaPasangan,
        translateHouseStatus(r.statusRumah, lang),
        r.namaPengontrak,
      ]),
    );
  };

  const handleExportHistoryCsv = () => {
    downloadCsv(
      'Histori_Perubahan_Dinaya_Garden_City.csv',
      isEn
        ? ['ID', 'Time', 'Admin', 'Section', 'Action', 'Target', 'Summary', 'Details']
        : ['ID', 'Waktu', 'Admin', 'Menu', 'Aksi', 'Target', 'Ringkasan', 'Detail'],
      filteredAuditLogs.map((l) => [
        l.id,
        formatTimestampId(l.timestamp, lang),
        l.actorEmail,
        getAuditEntityLabel(l.entity, lang),
        getAuditActionLabel(l.action, lang),
        l.targetId,
        l.summary,
        l.details,
      ]),
    );
  };

  const allNavItems: { id: NavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }[] = [
    {
      id: 'ringkasan',
      label: isEn ? 'Summary' : 'Ringkasan',
      shortLabel: isEn ? 'Home' : 'Ringkas',
      icon: LayoutDashboard,
    },
    {
      id: 'iuran',
      label: isEn ? 'Dues' : 'Iuran Warga',
      shortLabel: isEn ? 'Dues' : 'Iuran',
      icon: Home,
    },
    {
      id: 'masuk',
      label: isEn ? 'Inflow' : 'Kas Masuk',
      shortLabel: isEn ? 'Inflow' : 'Masuk',
      icon: ArrowDownLeft,
    },
    {
      id: 'keluar',
      label: isEn ? 'Outflow' : 'Kas Keluar',
      shortLabel: isEn ? 'Outflow' : 'Keluar',
      icon: ArrowUpRight,
    },
    {
      id: 'warga',
      label: isEn ? 'Residents' : 'Data Warga',
      shortLabel: isEn ? 'Units' : 'Warga',
      icon: Users,
    },
    {
      id: 'histori',
      label: isEn ? 'History' : 'Histori',
      shortLabel: isEn ? 'History' : 'Histori',
      icon: History,
    },
    {
      id: 'pengaturan',
      label: isEn ? 'Settings' : 'Pengaturan',
      shortLabel: isEn ? 'Setup' : 'Atur',
      icon: Settings,
    },
  ];

  const visibleNavItems = appState.isPengurus ? allNavItems : [allNavItems[0]];

  const completionPct =
    activeResidents.length > 0
      ? Math.round((paidResidentsForPeriod.length / activeResidents.length) * 100)
      : 0;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 text-slate-900">
      {/* Sticky Header stays above modals (z-50) for continuous context & easy input */}
      <header className="sticky top-0 z-50 h-[58px] sm:h-[62px] border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-2 sm:gap-5 px-3 sm:px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('ringkasan');
            }}
            className="flex items-center gap-2 sm:gap-2.5 min-w-0"
          >
            <img
              src="/logo-dinaya.png"
              alt="Logo Dinaya Garden City"
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg object-cover border border-slate-200 shrink-0"
            />
            <span className="font-display text-sm sm:text-lg font-bold tracking-tight text-slate-900 truncate">
              Dinaya Garden City
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-4 xl:gap-5" aria-label={isEn ? 'Main navigation' : 'Navigasi utama'}>
            {visibleNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setTxCategoryFilter('SEMUA');
                    setSearchQuery('');
                  }}
                  className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-teal-700 text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Compact Dual-Language Switcher (ID | EN) */}
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5"
              role="group"
              aria-label={isEn ? 'Language switcher' : 'Pilih bahasa'}
            >
              <button
                type="button"
                onClick={() => setLang('id')}
                className={`min-h-[30px] sm:min-h-[32px] rounded-md px-2 sm:px-2.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  lang === 'id'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                ID
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[30px] sm:min-h-[32px] rounded-md px-2 sm:px-2.5 text-[11px] font-bold transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                EN
              </button>
            </div>

            {appState.isPengurus && accessToken ? (
              <button
                type="button"
                onClick={() => void handleAdminLogout()}
                className="inline-flex min-h-[36px] sm:min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 text-slate-500" />
                <span>{isEn ? 'Sign Out' : 'Keluar'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="min-h-[36px] sm:min-h-[38px] rounded-lg bg-[#122320] px-2.5 sm:px-4 py-1.5 text-xs font-semibold text-[#E8D5A7] transition-colors hover:bg-[#19302C] whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isEn ? 'Admin Sign In' : 'Masuk Admin'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1360px] px-3 sm:px-6 pt-4 sm:pt-5 pb-24 md:pb-8 space-y-4 sm:space-y-6">
        {/* Workspace Toolbar */}
        <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-slate-900">
              {isEn
                ? 'Community Cash & Monthly Dues Transparency'
                : 'Transparansi Kas & Iuran Bulanan'}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span>
                {activeResidents.length} {isEn ? 'Units' : 'Unit'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isEn ? 'Dues' : 'Iuran'}{' '}
                <strong className="font-mono-tabular font-semibold text-slate-700">
                  {formatRupiah(appState.settings.monthlyDuesAmount)}
                </strong>
                /{isEn ? 'mo' : 'bln'}
              </span>
              {appState.settings.bankInfo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-700 break-words">
                    {isEn ? 'Acc' : 'Rek'}: {appState.settings.bankInfo}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {/* Period Picker (starts from Desember 2026) */}
            <div className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white shadow-2xs max-w-full">
              <button
                type="button"
                disabled={selectedPeriod <= BILLING_START_PERIOD}
                onClick={() =>
                  setSelectedPeriod((p) => {
                    const prev = shiftPeriod(p, -1);
                    return prev < BILLING_START_PERIOD ? BILLING_START_PERIOD : prev;
                  })
                }
                aria-label={isEn ? 'Previous month' : 'Bulan sebelumnya'}
                className="min-h-[40px] min-w-[34px] sm:min-w-[38px] flex items-center justify-center rounded-l-xl text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[108px] sm:min-w-[124px] px-1 text-center text-xs font-semibold text-slate-900 whitespace-nowrap">
                {formatPeriodLabel(selectedPeriod, lang)}
              </span>
              <button
                type="button"
                onClick={() => setSelectedPeriod((p) => shiftPeriod(p, 1))}
                aria-label={isEn ? 'Next month' : 'Bulan berikutnya'}
                className="min-h-[40px] min-w-[34px] sm:min-w-[38px] flex items-center justify-center rounded-r-xl text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <PWAInstallButton lang={lang} />

            <button
              type="button"
              onClick={() => setNotificationModalOpen(true)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                overdueMoreThanOneCount > 0
                  ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                  : arrearsNotifications.length > 0
                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{isEn ? 'Notifications' : 'Notifikasi'}</span>
              {arrearsNotifications.length > 0 && (
                <span className="font-mono-tabular font-bold">
                  ({arrearsNotifications.length})
                </span>
              )}
            </button>

            {appState.isPengurus && accessToken && (
              <button
                type="button"
                onClick={() => {
                  setTxModalType(activeTab === 'keluar' ? 'keluar' : 'masuk');
                  setTxModalOpen(true);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isEn ? 'Record Cash' : 'Catat Kas'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Alert / Toast Bars */}
        {bannerError && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{bannerError}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerError('')}
              className="text-xs font-semibold text-red-700 hover:underline cursor-pointer shrink-0"
            >
              {isEn ? 'Close' : 'Tutup'}
            </button>
          </div>
        )}

        {toastMessage && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
            <span>{toastMessage}</span>
          </div>
        )}

        {!notifBannerDismissed && arrearsNotifications.length > 0 && (
          <div
            className={`flex flex-col gap-3 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
              overdueMoreThanOneCount > 0
                ? 'border-red-200 bg-red-50/80 text-red-900'
                : 'border-amber-200 bg-amber-50/80 text-amber-900'
            }`}
          >
            <div className="flex items-start sm:items-center gap-2.5 text-xs">
              {overdueMoreThanOneCount > 0 ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 mt-0.5 sm:mt-0" />
              ) : (
                <Bell className="h-4 w-4 shrink-0 text-amber-700 mt-0.5 sm:mt-0" />
              )}
              <div>
                {overdueMoreThanOneCount > 0 ? (
                  isEn ? (
                    <span>
                      <strong className="font-mono-tabular">{overdueMoreThanOneCount}</strong>{' '}
                      residents overdue &gt; 1 month · Total{' '}
                      <strong className="font-mono-tabular">{arrearsNotifications.length}</strong>{' '}
                      unpaid units through {formatPeriodLabel(selectedPeriod, 'en')}.
                    </span>
                  ) : (
                    <span>
                      <strong className="font-mono-tabular">{overdueMoreThanOneCount}</strong> warga
                      nunggak lebih dari 1 bulan · Total{' '}
                      <strong className="font-mono-tabular">{arrearsNotifications.length}</strong>{' '}
                      unit belum lunas s.d. {formatPeriodLabel(selectedPeriod, 'id')}.
                    </span>
                  )
                ) : isEn ? (
                  <span>
                    <strong className="font-mono-tabular">{arrearsNotifications.length}</strong>{' '}
                    residents have not paid dues for {formatPeriodLabel(selectedPeriod, 'en')}.
                  </span>
                ) : (
                  <span>
                    <strong className="font-mono-tabular">{arrearsNotifications.length}</strong>{' '}
                    warga belum membayar iuran periode {formatPeriodLabel(selectedPeriod, 'id')}.
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setNotificationModalOpen(true)}
                className="min-h-[36px] rounded-lg bg-white border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-900 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                {appState.isPengurus
                  ? isEn
                    ? 'View & Send WA Reminder →'
                    : 'Lihat & Kirim Pengingat WA →'
                  : isEn
                    ? 'View Arrears List →'
                    : 'Lihat Daftar Tunggakan →'}
              </button>
              <button
                type="button"
                onClick={() => setNotifBannerDismissed(true)}
                className="min-h-[36px] px-2 text-xs font-semibold opacity-75 hover:opacity-100 cursor-pointer"
              >
                {isEn ? 'Dismiss' : 'Tutup'}
              </button>
            </div>
          </div>
        )}

        {/* 4-Column KPI Strip (all cash figures clickable to audit source) */}
        <section
          aria-label={isEn ? 'Financial Summary' : 'Ringkasan Keuangan'}
          className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setCashBreakdown({ open: true, mode: 'saldo' })}
            className="group min-w-0 overflow-hidden rounded-2xl border border-[#122320] bg-[#122320] p-3.5 sm:p-5 text-left text-white shadow-sm transition-all hover:bg-[#182E2A] cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-[#E8D5A7]/85">
              <span className="truncate">{isEn ? 'Current Cash Balance' : 'Saldo Kas Saat Ini'}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[#C6A562] transition-transform group-hover:translate-x-0.5" />
            </div>
            <div className="mt-2 font-mono-tabular text-base sm:text-2xl font-bold text-white truncate">
              {loading ? '...' : formatRupiah(financials.saldoKas)}
            </div>
            <div className="mt-1.5 text-[11px] text-[#E8D5A7] group-hover:underline truncate">
              {isEn ? '2-month breakdown & closing →' : 'Rincian 2 bulan & closing →'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCashBreakdown({ open: true, mode: 'masuk' })}
            className="group min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 text-left shadow-2xs transition-all hover:border-teal-600 hover:shadow-sm cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-slate-500">
              <span className="truncate">{isEn ? 'Cash Inflow' : 'Kas Masuk'}</span>
              <ArrowDownLeft className="h-4 w-4 shrink-0 text-teal-700" />
            </div>
            <div className="mt-2 font-mono-tabular text-base sm:text-2xl font-bold text-teal-800 truncate">
              {loading ? '...' : formatRupiah(financials.monthMasuk)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 truncate">
              Total:{' '}
              <span className="font-mono-tabular font-semibold text-slate-700">
                {formatRupiah(financials.totalMasuk)}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCashBreakdown({ open: true, mode: 'keluar' })}
            className="group min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 text-left shadow-2xs transition-all hover:border-red-500 hover:shadow-sm cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-slate-500">
              <span className="truncate">{isEn ? 'Cash Outflow' : 'Kas Keluar'}</span>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-red-600" />
            </div>
            <div className="mt-2 font-mono-tabular text-base sm:text-2xl font-bold text-red-700 truncate">
              {loading ? '...' : formatRupiah(financials.monthKeluar)}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500 truncate">
              Total:{' '}
              <span className="font-mono-tabular font-semibold text-slate-700">
                {formatRupiah(financials.totalKeluar)}
              </span>
            </div>
          </button>

          {appState.isPengurus ? (
            <button
              type="button"
              onClick={() => {
                setActiveTab('iuran');
                setDuesFilter('belum');
                setDuesViewMode('bulanan');
              }}
              className="group min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 text-left shadow-2xs transition-all hover:border-teal-600 hover:shadow-sm cursor-pointer"
            >
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-slate-500">
                <span className="truncate">
                  {isEn ? 'Dues' : 'Iuran'} {formatPeriodLabel(selectedPeriod, lang)}
                </span>
                <span className="shrink-0 font-semibold text-teal-700">{completionPct}%</span>
              </div>
              <div className="mt-2 font-mono-tabular text-base sm:text-2xl font-bold text-slate-900 truncate">
                {paidResidentsForPeriod.length}/{activeResidents.length}
              </div>
              <div className="mt-1.5 text-[11px] font-semibold text-red-700 group-hover:underline truncate">
                {unpaidResidentsForPeriod.length} {isEn ? 'unpaid →' : 'belum bayar →'}
              </div>
            </button>
          ) : (
            <div className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-5 text-left shadow-2xs">
              <div className="flex items-center justify-between gap-1 text-[11px] sm:text-xs font-medium text-slate-500">
                <span className="truncate">
                  {isEn ? 'Dues' : 'Iuran'} {formatPeriodLabel(selectedPeriod, lang)}
                </span>
                <span className="shrink-0 font-semibold text-teal-700">{completionPct}%</span>
              </div>
              <div className="mt-2 font-mono-tabular text-base sm:text-2xl font-bold text-slate-900 truncate">
                {paidResidentsForPeriod.length}/{activeResidents.length}
              </div>
              <div className="mt-1.5 text-[11px] font-semibold text-red-700 truncate">
                {unpaidResidentsForPeriod.length} {isEn ? 'unpaid' : 'belum bayar'}
              </div>
            </div>
          )}
        </section>

        {/* TAB 1: RINGKASAN (Accessible to everyone) */}
        {activeTab === 'ringkasan' && (
          <div className="space-y-5">
            {/* Horizontal Scrollable Progres per Blok */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                <h2 className="font-display text-sm sm:text-base font-bold text-slate-900">
                  {isEn ? 'Progress by Block' : 'Progres per Blok'} —{' '}
                  {formatPeriodLabel(selectedPeriod, lang)}
                </h2>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      blockScrollRef.current?.scrollBy({ left: -300, behavior: 'smooth' })
                    }
                    aria-label={isEn ? 'Scroll blocks left' : 'Geser blok ke kiri'}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      blockScrollRef.current?.scrollBy({ left: 300, behavior: 'smooth' })
                    }
                    aria-label={isEn ? 'Scroll blocks right' : 'Geser blok ke kanan'}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div
                ref={blockScrollRef}
                className="flex gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar px-4 py-4 sm:px-5"
              >
                {blockStats.map((b) => {
                  const pct = b.total > 0 ? Math.round((b.lunas / b.total) * 100) : 0;
                  const allPaid = b.belum === 0;
                  return (
                    <button
                      key={b.blok}
                      type="button"
                      onClick={() => setSelectedBlockModal(b.blok)}
                      className="group min-w-[164px] sm:min-w-[184px] snap-start shrink-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition-all hover:border-teal-600 hover:bg-white hover:shadow-xs cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-bold text-slate-900">
                          {isEn ? `Block ${b.blok}` : `Blok ${b.blok}`}
                        </span>
                        <span className="font-mono-tabular text-xs font-semibold text-slate-700">
                          {b.lunas}/{b.total}
                        </span>
                      </div>

                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full transition-all ${allPaid ? 'bg-teal-600' : 'bg-teal-700'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <div className="mt-2.5 flex items-center justify-between text-[11px]">
                        <span className={`font-semibold ${allPaid ? 'text-teal-700' : 'text-red-700'}`}>
                          {allPaid
                            ? isEn
                              ? 'All Paid'
                              : 'Semua Lunas'
                            : isEn
                              ? `${b.belum} unpaid`
                              : `${b.belum} belum`}
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-teal-700" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Clean Cash Audit & Ledger Summary Grid (5-Row Fixed Height + Scroll) */}
            <div className="grid gap-5 lg:grid-cols-12 items-start">
              <section className="lg:col-span-7 min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                  <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 truncate">
                    {isEn ? 'Latest Cash Ledger' : 'Mutasi Kas Terbaru'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCashBreakdown({ open: true, mode: 'saldo' })}
                    className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isEn ? 'Balance Audit →' : 'Audit Saldo →'}
                  </button>
                </div>

                {appState.transactions.length === 0 ? (
                  <div className="h-[340px] px-4 py-6 text-center flex flex-col items-center justify-center gap-3">
                    <p className="text-sm text-slate-500">
                      {isEn
                        ? 'No cash inflow or outflow transactions recorded yet.'
                        : 'Belum ada catatan uang kas masuk maupun kas keluar.'}
                    </p>
                    {appState.isPengurus && (
                      <button
                        type="button"
                        onClick={() => {
                          setTxModalType('masuk');
                          setTxModalOpen(true);
                        }}
                        className="min-h-[42px] rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                      >
                        {isEn ? 'Record Opening Balance / Inflow' : 'Catat Saldo Awal / Kas Masuk'}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="h-[340px] overflow-y-auto divide-y divide-slate-100">
                    {[...appState.transactions]
                      .sort(
                        (a, b) =>
                          b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
                      )
                      .map((tx) => (
                        <button
                          key={tx.id}
                          type="button"
                          onClick={() => setCashBreakdown({ open: true, mode: tx.type })}
                          className="flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 sm:px-5 text-left text-sm transition-colors hover:bg-slate-50 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate">
                              {tx.description}
                            </div>
                            <div className="mt-0.5 text-xs text-slate-500 truncate">
                              <span className="font-mono-tabular">{formatDateId(tx.date, lang)}</span> ·{' '}
                              {translateCategory(tx.category, lang)} · {tx.counterparty}
                            </div>
                          </div>
                          <div
                            className={`font-mono-tabular text-xs font-bold whitespace-nowrap shrink-0 ${
                              tx.type === 'masuk' ? 'text-teal-700' : 'text-red-700'
                            }`}
                          >
                            {tx.type === 'masuk' ? '+' : '-'} {formatRupiah(tx.amount)}
                          </div>
                        </button>
                      ))}
                  </div>
                )}
              </section>

              <div className="space-y-5 lg:col-span-5 min-w-0">
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                    <button
                      type="button"
                      onClick={() => setCashBreakdown({ open: true, mode: 'masuk' })}
                      className="min-w-0 text-left cursor-pointer group"
                    >
                      <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 group-hover:text-teal-700 truncate">
                        {isEn ? 'Cash Inflow Sources' : 'Sumber Kas Masuk'}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {formatPeriodLabel(selectedPeriod, lang)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCashBreakdown({ open: true, mode: 'masuk' })}
                      className="font-mono-tabular text-xs font-bold text-teal-800 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {formatRupiah(financials.monthMasuk)} →
                    </button>
                  </div>

                  {incomeBreakdown.length === 0 ? (
                    <div className="h-[240px] px-4 py-6 flex items-center justify-center text-center text-xs text-slate-500">
                      {isEn
                        ? 'No cash inflow recorded in this period.'
                        : 'Belum ada pemasukan kas pada periode ini.'}
                    </div>
                  ) : (
                    <div className="h-[240px] overflow-y-auto divide-y divide-slate-100">
                      {incomeBreakdown.map(([cat, total]) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            if (appState.isPengurus) {
                              setActiveTab('masuk');
                              setTxPeriodFilter('bulan');
                              setTxCategoryFilter(cat);
                            } else {
                              setCashBreakdown({ open: true, mode: 'masuk' });
                            }
                          }}
                          className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 sm:px-5 text-left text-sm transition-colors hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="text-slate-700 font-medium truncate">
                            {translateCategory(cat, lang)}
                          </span>
                          <span className="font-mono-tabular font-semibold text-teal-700 whitespace-nowrap shrink-0">
                            {formatRupiah(total)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
                    <button
                      type="button"
                      onClick={() => setCashBreakdown({ open: true, mode: 'keluar' })}
                      className="min-w-0 text-left cursor-pointer group"
                    >
                      <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 group-hover:text-red-700 truncate">
                        {isEn ? 'Cash Outflow Breakdown' : 'Rincian Kas Keluar'}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {formatPeriodLabel(selectedPeriod, lang)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCashBreakdown({ open: true, mode: 'keluar' })}
                      className="font-mono-tabular text-xs font-bold text-red-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {formatRupiah(financials.monthKeluar)} →
                    </button>
                  </div>

                  {expenseBreakdown.length === 0 ? (
                    <div className="h-[240px] px-4 py-6 flex items-center justify-center text-center text-xs text-slate-500">
                      {isEn
                        ? 'No cash outflow recorded in this period.'
                        : 'Belum ada pengeluaran kas pada periode ini.'}
                    </div>
                  ) : (
                    <div className="h-[240px] overflow-y-auto divide-y divide-slate-100">
                      {expenseBreakdown.map(([cat, total]) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            if (appState.isPengurus) {
                              setActiveTab('keluar');
                              setTxPeriodFilter('bulan');
                              setTxCategoryFilter(cat);
                            } else {
                              setCashBreakdown({ open: true, mode: 'keluar' });
                            }
                          }}
                          className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 sm:px-5 text-left text-sm transition-colors hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="text-slate-700 font-medium truncate">
                            {translateCategory(cat, lang)}
                          </span>
                          <span className="font-mono-tabular font-semibold text-red-700 whitespace-nowrap shrink-0">
                            {formatRupiah(total)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: IURAN WARGA (Admin & Pengurus) */}
        {appState.isPengurus && activeTab === 'iuran' && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex flex-col gap-3.5 border-b border-slate-200 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                    {isEn ? 'Resident Dues' : 'Iuran Warga'} — {formatPeriodLabel(selectedPeriod, lang)}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2 max-w-full">
                  <div className="inline-flex rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setDuesViewMode('bulanan')}
                      className={`min-h-[36px] rounded-md px-2.5 sm:px-3 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        duesViewMode === 'bulanan'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {isEn ? 'Monthly' : 'Bulanan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuesViewMode('tahunan')}
                      className={`min-h-[36px] rounded-md px-2.5 sm:px-3 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        duesViewMode === 'tahunan'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {isEn ? `Matrix ${selectedYear}` : `Matriks ${selectedYear}`}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDuesDefaultModalOpen(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <Settings2 className="h-3.5 w-3.5 text-teal-700 shrink-0" />
                    <span className="font-mono-tabular">
                      Default: {formatRupiah(appState.settings.monthlyDuesAmount)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportDuesCsv}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
                {duesViewMode === 'bulanan' && (
                  <div className="grid grid-cols-3 w-full sm:inline-flex sm:w-auto rounded-lg bg-slate-100 p-1">
                    <button
                      type="button"
                      onClick={() => setDuesFilter('belum')}
                      className={`min-w-0 min-h-[38px] rounded-md px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold truncate cursor-pointer ${
                        duesFilter === 'belum'
                          ? 'bg-white text-red-700 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {isEn ? 'Unpaid' : 'Belum'} ({unpaidResidentsForPeriod.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuesFilter('lunas')}
                      className={`min-w-0 min-h-[38px] rounded-md px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold truncate cursor-pointer ${
                        duesFilter === 'lunas'
                          ? 'bg-white text-teal-800 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {isEn ? 'Paid' : 'Lunas'} ({paidResidentsForPeriod.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuesFilter('semua')}
                      className={`min-w-0 min-h-[38px] rounded-md px-1.5 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold truncate cursor-pointer ${
                        duesFilter === 'semua'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      {isEn ? 'All' : 'Semua'} ({activeResidents.length})
                    </button>
                  </div>
                )}

                <select
                  value={selectedBlock}
                  onChange={(e) => setSelectedBlock(e.target.value)}
                  aria-label={isEn ? 'Filter Block' : 'Filter Blok'}
                  className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-700 focus:outline-none"
                >
                  <option value="SEMUA">{isEn ? 'All Blocks' : 'Semua Blok'}</option>
                  {blocks.map((b) => (
                    <option key={b} value={b}>
                      {isEn ? `Block ${b}` : `Blok ${b}`}
                    </option>
                  ))}
                </select>

                <div className="relative w-full sm:flex-1 min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isEn ? 'Search name or unit (e.g. A-01)...' : 'Cari nama atau blok (mis. A-01)...'
                    }
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {duesViewMode === 'bulanan' ? (
              filteredDuesResidents.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  {isEn
                    ? 'No resident records match this filter.'
                    : 'Tidak ada data warga yang cocok dengan filter ini.'}
                </div>
              ) : (
                <>
                  {/* Mobile Card List (<= md) */}
                  <div className="divide-y divide-slate-100 md:hidden">
                    {filteredDuesResidents.map((r) => {
                      const payment = paidMapForPeriod.get(r.id);
                      const arrears = arrearsMap.get(r.id);
                      const contactPhone = r.noHpPengontrak || r.noHp || r.noHpPasangan;
                      return (
                        <div key={r.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setResidentModal({ open: true, mode: 'view', resident: r })
                                }
                                className="flex items-center gap-2 text-left cursor-pointer"
                              >
                                <span className="font-mono-tabular text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                                  {r.id}
                                </span>
                                <span className="font-semibold text-sm text-slate-900 truncate">
                                  {r.namaKonsumen}
                                </span>
                              </button>
                              {r.namaPengontrak && (
                                <div className="mt-1 text-xs text-amber-700">
                                  {isEn ? 'Tenant' : 'Pengontrak'}: {r.namaPengontrak}
                                </div>
                              )}
                              <div className="mt-1 text-xs text-slate-500">
                                {translateHouseStatus(r.statusRumah, lang)}
                              </div>
                            </div>

                            {payment ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 shrink-0">
                                <CheckCircle2 className="h-4 w-4" />
                                <span>{isEn ? 'Paid' : 'Lunas'}</span>
                              </span>
                            ) : arrears?.isOverdueMoreThanOneMonth ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 shrink-0">
                                <AlertTriangle className="h-4 w-4" />
                                <span>
                                  {isEn
                                    ? `Overdue ${arrears.unpaidMonths.length} Mo`
                                    : `Nunggak ${arrears.unpaidMonths.length} Bln`}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 shrink-0">
                                <AlertCircle className="h-4 w-4" />
                                <span>{isEn ? 'Unpaid' : 'Belum Bayar'}</span>
                              </span>
                            )}
                          </div>

                          {payment && (
                            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                              <span className="font-mono-tabular text-slate-600">
                                {formatDateId(payment.paidAt, lang)} ·{' '}
                                {translatePaymentMethod(payment.method, lang)}
                              </span>
                              <span className="font-mono-tabular font-bold text-teal-800">
                                {formatRupiah(payment.amount)}
                              </span>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            {payment ? (
                              <button
                                type="button"
                                onClick={() => openReceiptForPayment(r, payment)}
                                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 cursor-pointer"
                              >
                                <Receipt className="h-4 w-4 text-teal-700" />
                                <span>{isEn ? 'Receipt' : 'Bukti Bayar'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openInvoiceForResident(r)}
                                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 cursor-pointer"
                              >
                                <Receipt className="h-4 w-4 text-slate-600" />
                                <span>{isEn ? 'Invoice' : 'Tagih / Billing'}</span>
                              </button>
                            )}

                            {payment ? (
                              isAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleUnpayDues(r)}
                                  className="min-h-[44px] rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 cursor-pointer"
                                >
                                  {isEn ? 'Cancel' : 'Batalkan'}
                                </button>
                              )
                            ) : (
                              appState.isPengurus && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDuesPayInitialMonths(arrears?.unpaidMonths.length ?? 1);
                                    setDuesPayTarget(r);
                                  }}
                                  className="flex-1 min-h-[44px] rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                                >
                                  {isEn ? 'Pay Dues' : 'Bayar Iuran'}
                                </button>
                              )
                            )}

                            {appState.isPengurus && contactPhone && (
                              <button
                                type="button"
                                onClick={() => handleCopyPhone(contactPhone, r.id)}
                                aria-label={isEn ? `Copy phone ${r.id}` : `Salin nomor HP ${r.id}`}
                                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                              >
                                <Copy className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (>= md) */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                          <th className="px-4 py-3">Unit</th>
                          <th className="px-4 py-3">
                            {isEn ? 'Owner & Occupant' : 'Pemilik & Penghuni'}
                          </th>
                          <th className="px-4 py-3">{isEn ? 'Occupancy' : 'Hunian'}</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">{isEn ? 'Amount' : 'Nominal'}</th>
                          <th className="px-4 py-3">{isEn ? 'Paid Date' : 'Tgl Bayar'}</th>
                          {appState.isPengurus && (
                            <th className="px-4 py-3">{isEn ? 'Contact' : 'Kontak'}</th>
                          )}
                          <th className="px-4 py-3 text-right">
                            {isEn ? 'Action & Billing' : 'Aksi & Billing'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredDuesResidents.map((r) => {
                          const payment = paidMapForPeriod.get(r.id);
                          const arrears = arrearsMap.get(r.id);
                          const contactPhone = r.noHpPengontrak || r.noHp || r.noHpPasangan;
                          return (
                            <tr key={r.id} className="hover:bg-slate-50/80">
                              <td className="px-4 py-3 font-mono-tabular text-xs font-bold text-slate-900 whitespace-nowrap">
                                {r.id}
                              </td>
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setResidentModal({ open: true, mode: 'view', resident: r })
                                  }
                                  className="text-left font-medium text-slate-900 hover:text-teal-700 hover:underline cursor-pointer"
                                >
                                  {r.namaKonsumen}
                                </button>
                                {r.namaPengontrak ? (
                                  <div className="text-xs text-amber-700">
                                    {isEn ? 'Tenant' : 'Pengontrak'}: {r.namaPengontrak}
                                  </div>
                                ) : r.namaPasangan ? (
                                  <div className="text-xs text-slate-500">
                                    {isEn ? 'Spouse' : 'Pasangan'}: {r.namaPasangan}
                                  </div>
                                ) : null}
                              </td>
                              <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                                {translateHouseStatus(r.statusRumah, lang)}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                {payment ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
                                    <CheckCircle2 className="h-4 w-4" />
                                    <span>{isEn ? 'Paid' : 'Lunas'}</span>
                                  </span>
                                ) : arrears?.isOverdueMoreThanOneMonth ? (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
                                    <AlertTriangle className="h-4 w-4" />
                                    <span>
                                      {isEn
                                        ? `Overdue ${arrears.unpaidMonths.length} Mo`
                                        : `Nunggak ${arrears.unpaidMonths.length} Bln`}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                                    <AlertCircle className="h-4 w-4" />
                                    <span>{isEn ? 'Unpaid' : 'Belum Bayar'}</span>
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right font-mono-tabular text-xs font-semibold text-slate-900 whitespace-nowrap">
                                {payment ? formatRupiah(payment.amount) : '-'}
                              </td>
                              <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                                {payment
                                  ? `${formatDateId(payment.paidAt, lang)} · ${translatePaymentMethod(payment.method, lang)}`
                                  : '-'}
                              </td>
                              {appState.isPengurus && (
                                <td className="px-4 py-3 whitespace-nowrap">
                                  {contactPhone ? (
                                    <button
                                      type="button"
                                      onClick={() => handleCopyPhone(contactPhone, r.id)}
                                      className="inline-flex items-center gap-1 text-xs font-mono-tabular text-slate-600 hover:text-teal-700 cursor-pointer"
                                      title={isEn ? 'Copy phone number' : 'Salin nomor HP'}
                                    >
                                      <Copy className="h-3 w-3" />
                                      <span>{contactPhone}</span>
                                    </button>
                                  ) : (
                                    <span className="text-xs text-slate-400">-</span>
                                  )}
                                </td>
                              )}
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  {payment ? (
                                    <button
                                      type="button"
                                      onClick={() => openReceiptForPayment(r, payment)}
                                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                    >
                                      {isEn ? 'Receipt' : 'Bukti Bayar'}
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openInvoiceForResident(r)}
                                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                    >
                                      {isEn ? 'Invoice' : 'Billing'}
                                    </button>
                                  )}

                                  {payment ? (
                                    isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => handleUnpayDues(r)}
                                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                      >
                                        {isEn ? 'Cancel' : 'Batalkan'}
                                      </button>
                                    )
                                  ) : (
                                    appState.isPengurus && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDuesPayInitialMonths(arrears?.unpaidMonths.length ?? 1);
                                          setDuesPayTarget(r);
                                        }}
                                        className="rounded-md bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                                      >
                                        {isEn ? 'Pay Dues' : 'Bayar Iuran'}
                                      </button>
                                    )
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )
            ) : (
              /* 12-Month Matrix View */
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
                      <th className="sticky left-0 bg-slate-50 px-4 py-3">Unit</th>
                      <th className="px-3 py-3 min-w-[160px]">{isEn ? 'Resident' : 'Warga'}</th>
                      {Array.from({ length: 12 }, (_, i) => (
                        <th key={i} className="px-2 py-3 text-center">
                          {getShortMonthLabel(i + 1, lang)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeResidents
                      .filter((r) => selectedBlock === 'SEMUA' || r.blok === selectedBlock)
                      .filter((r) => {
                        const q = searchQuery.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          r.id.toLowerCase().includes(q) ||
                          r.namaKonsumen.toLowerCase().includes(q) ||
                          r.namaPengontrak.toLowerCase().includes(q)
                        );
                      })
                      .map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="sticky left-0 bg-white px-4 py-2.5 font-mono-tabular font-bold text-slate-900">
                            {r.id}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-800">
                            {r.namaPengontrak || r.namaKonsumen}
                          </td>
                          {Array.from({ length: 12 }, (_, idx) => {
                            const p = `${selectedYear}-${String(idx + 1).padStart(2, '0')}`;
                            const paid = appState.duesPayments.some(
                              (d) => d.residentId === r.id && d.period === p,
                            );
                            return (
                              <td key={p} className="px-2 py-2.5 text-center">
                                {paid ? (
                                  <span
                                    className="inline-flex items-center justify-center font-semibold text-teal-700"
                                    title={`${isEn ? 'Paid' : 'Lunas'} ${p}`}
                                  >
                                    ✓
                                  </span>
                                ) : p < BILLING_START_PERIOD ? (
                                  <span
                                    className="text-slate-200"
                                    title={
                                      isEn
                                        ? `Before billing period (${p})`
                                        : `Sebelum periode billing (${p})`
                                    }
                                  >
                                    ·
                                  </span>
                                ) : (
                                  <span
                                    className="text-slate-400"
                                    title={`${isEn ? 'Unpaid' : 'Belum'} ${p}`}
                                  >
                                    —
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 3 & 4: KAS MASUK / KAS KELUAR (Admin & Pengurus) */}
        {appState.isPengurus && (activeTab === 'masuk' || activeTab === 'keluar') && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex flex-col gap-3.5 border-b border-slate-200 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                    {activeTab === 'masuk'
                      ? isEn
                        ? 'Cash Inflow Ledger'
                        : 'Buku Uang Kas Masuk'
                      : isEn
                        ? 'Cash Outflow Ledger'
                        : 'Buku Uang Kas Keluar'}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2 max-w-full">
                  <button
                    type="button"
                    onClick={() => setCatManager({ open: true, type: activeTab })}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Manage Categories' : 'Kelola Kategori'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportTransactionsCsv(activeTab)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxModalType(activeTab);
                      setTxModalOpen(true);
                    }}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap cursor-pointer ${
                      activeTab === 'masuk'
                        ? 'bg-teal-700 hover:bg-teal-800'
                        : 'bg-red-600 hover:bg-red-700'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>
                      {activeTab === 'masuk'
                        ? isEn
                          ? 'Add Cash Inflow'
                          : 'Tambah Kas Masuk'
                        : isEn
                          ? 'Add Cash Outflow'
                          : 'Tambah Kas Keluar'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
                <div className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setTxPeriodFilter('bulan')}
                    className={`min-w-0 min-h-[36px] rounded-md px-2 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold truncate cursor-pointer ${
                      txPeriodFilter === 'bulan'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {formatPeriodLabel(selectedPeriod, lang)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTxPeriodFilter('semua')}
                    className={`min-w-0 min-h-[36px] rounded-md px-2 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold truncate cursor-pointer ${
                      txPeriodFilter === 'semua'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    {isEn ? 'All Time' : 'Semua Waktu'}
                  </button>
                </div>

                <select
                  value={txCategoryFilter}
                  onChange={(e) => setTxCategoryFilter(e.target.value)}
                  className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-700 focus:outline-none"
                >
                  <option value="SEMUA">{isEn ? 'All Categories' : 'Semua Kategori'}</option>
                  {availableTxCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {translateCategory(cat, lang)}
                    </option>
                  ))}
                </select>

                <div className="relative w-full sm:flex-1 min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isEn
                        ? 'Search description, source, or recipient...'
                        : 'Cari keterangan, sumber, atau penerima...'
                    }
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {filteredTransactions.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm text-slate-500">
                  {isEn
                    ? `No ${activeTab === 'masuk' ? 'cash inflow' : 'cash outflow'} records match this filter.`
                    : `Belum ada catatan ${activeTab === 'masuk' ? 'uang kas masuk' : 'uang kas keluar'} untuk filter yang dipilih.`}
                </p>
                {appState.isPengurus && (
                  <button
                    type="button"
                    onClick={() => {
                      setTxModalType(activeTab);
                      setTxModalOpen(true);
                    }}
                    className="min-h-[44px] rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    {activeTab === 'masuk'
                      ? isEn
                        ? 'Record First Cash Inflow'
                        : 'Catat Kas Masuk Pertama'
                      : isEn
                        ? 'Record First Cash Outflow'
                        : 'Catat Kas Keluar Pertama'}
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Mobile Transaction Cards */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {filteredTransactions.map((tx) => (
                    <div key={tx.id} className="p-4 flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-semibold text-slate-900">
                          {translateCategory(tx.category, lang)}
                        </div>
                        <div className="text-sm font-medium text-slate-800">{tx.description}</div>
                        <div className="text-xs text-slate-500">
                          <span className="font-mono-tabular">{formatDateId(tx.date, lang)}</span> ·{' '}
                          {tx.counterparty} · {translatePaymentMethod(tx.method, lang)}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <span
                          className={`font-mono-tabular text-sm font-bold ${
                            tx.type === 'masuk' ? 'text-teal-700' : 'text-red-700'
                          }`}
                        >
                          {formatRupiah(tx.amount)}
                        </span>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTransaction(tx)}
                            aria-label={isEn ? `Delete ${tx.description}` : `Hapus ${tx.description}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="px-4 py-3">{isEn ? 'Date' : 'Tanggal'}</th>
                        <th className="px-4 py-3">{isEn ? 'Category' : 'Kategori'}</th>
                        <th className="px-4 py-3">
                          {activeTab === 'masuk'
                            ? isEn
                              ? 'Source / Unit'
                              : 'Sumber / Unit'
                            : isEn
                              ? 'Recipient / Vendor'
                              : 'Penerima / Vendor'}
                        </th>
                        <th className="px-4 py-3">{isEn ? 'Description' : 'Keterangan'}</th>
                        <th className="px-4 py-3">{isEn ? 'Method' : 'Metode'}</th>
                        <th className="px-4 py-3 text-right">{isEn ? 'Amount' : 'Nominal'}</th>
                        {isAdmin && (
                          <th className="px-4 py-3 text-right">{isEn ? 'Delete' : 'Hapus'}</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredTransactions.map((tx) => (
                        <tr key={tx.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                            {formatDateId(tx.date, lang)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                            {translateCategory(tx.category, lang)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-900">
                            {tx.counterparty}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">{tx.description}</td>
                          <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                            {translatePaymentMethod(tx.method, lang)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono-tabular text-xs font-bold whitespace-nowrap ${
                              tx.type === 'masuk' ? 'text-teal-700' : 'text-red-700'
                            }`}
                          >
                            {formatRupiah(tx.amount)}
                          </td>
                          {isAdmin && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleDeleteTransaction(tx)}
                                aria-label={
                                  isEn ? `Delete ${tx.description}` : `Hapus ${tx.description}`
                                }
                                className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5 text-xs font-semibold text-slate-700 rounded-b-2xl">
                  <span>
                    {filteredTransactions.length} {isEn ? 'records' : 'catatan'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCashBreakdown({ open: true, mode: activeTab })}
                    className="font-mono-tabular text-sm text-slate-900 hover:text-teal-700 hover:underline cursor-pointer"
                  >
                    Total:{' '}
                    {formatRupiah(
                      filteredTransactions.reduce((sum, tx) => sum + tx.amount, 0),
                    )}{' '}
                    →
                  </button>
                </div>
              </>
            )}
          </section>
        )}

        {/* TAB 5: DATA WARGA (Admin & Pengurus) */}
        {appState.isPengurus && activeTab === 'warga' && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex flex-col gap-3.5 border-b border-slate-200 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                    {isEn
                      ? `Residents Directory (${appState.residents.length} Units)`
                      : `Data Warga (${appState.residents.length} Rumah)`}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportResidentsCsv}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setResidentModal({ open: true, mode: 'create', resident: null })
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Add Resident' : 'Tambah Warga'}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
                <select
                  value={selectedBlock}
                  onChange={(e) => setSelectedBlock(e.target.value)}
                  className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-700 focus:outline-none"
                >
                  <option value="SEMUA">{isEn ? 'All Blocks' : 'Semua Blok'}</option>
                  {blocks.map((b) => (
                    <option key={b} value={b}>
                      {isEn ? `Block ${b}` : `Blok ${b}`}
                    </option>
                  ))}
                </select>

                <div className="relative w-full sm:flex-1 min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isEn
                        ? 'Search owner, spouse, tenant, or block...'
                        : 'Cari nama pemilik, pasangan, pengontrak, atau blok...'
                    }
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Mobile Resident Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {filteredDirectoryResidents.map((r) => (
                <div key={r.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                        {r.id}
                      </span>
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {r.namaKonsumen}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                      {translateHouseStatus(r.statusRumah, lang)}
                      {r.namaPengontrak
                        ? ` · ${isEn ? 'Tenant' : 'Pengontrak'}: ${r.namaPengontrak}`
                        : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setResidentModal({
                        open: true,
                        mode: appState.isPengurus ? 'edit' : 'view',
                        resident: r,
                      })
                    }
                    className="min-h-[40px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-teal-700 shrink-0 cursor-pointer"
                  >
                    {appState.isPengurus ? 'Edit' : isEn ? 'Details' : 'Detail'}
                  </button>
                </div>
              ))}
            </div>

            {/* Desktop Resident Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">No</th>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3">{isEn ? 'Owner Name' : 'Nama Pemilik / Konsumen'}</th>
                    <th className="px-4 py-3">{isEn ? 'Spouse' : 'Pasangan'}</th>
                    <th className="px-4 py-3">{isEn ? 'Occupancy' : 'Status Rumah'}</th>
                    <th className="px-4 py-3">{isEn ? 'Tenant' : 'Pengontrak'}</th>
                    {appState.isPengurus && (
                      <th className="px-4 py-3">{isEn ? 'Phone' : 'No. HP'}</th>
                    )}
                    <th className="px-4 py-3 text-right">{isEn ? 'Details' : 'Detail'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDirectoryResidents.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono-tabular text-xs text-slate-500">{r.no}</td>
                      <td className="px-4 py-3 font-mono-tabular text-xs font-bold text-slate-900 whitespace-nowrap">
                        {r.id}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{r.namaKonsumen}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{r.namaPasangan || '-'}</td>
                      <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                        {translateHouseStatus(r.statusRumah, lang)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {r.namaPengontrak || '-'}
                      </td>
                      {appState.isPengurus && (
                        <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                          {r.noHpPengontrak || r.noHp || r.noHpPasangan || '-'}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            setResidentModal({
                              open: true,
                              mode: appState.isPengurus ? 'edit' : 'view',
                              resident: r,
                            })
                          }
                          className="text-xs font-semibold text-teal-700 hover:underline cursor-pointer"
                        >
                          {appState.isPengurus
                            ? isEn
                              ? 'Edit / Card'
                              : 'Edit / Kartu'
                            : isEn
                              ? 'Dues Card'
                              : 'Kartu Iuran'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 6: HISTORI PERUBAHAN DATA (Admin & Pengurus) */}
        {appState.isPengurus && activeTab === 'histori' && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex flex-col gap-3.5 border-b border-slate-200 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                  {isEn
                    ? `Change History (${filteredAuditLogs.length})`
                    : `Histori Perubahan Data (${filteredAuditLogs.length})`}
                </h2>

                <button
                  type="button"
                  onClick={handleExportHistoryCsv}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
                <select
                  value={historyEntityFilter}
                  onChange={(e) => setHistoryEntityFilter(e.target.value as 'SEMUA' | AuditEntity)}
                  aria-label={isEn ? 'Filter History Section' : 'Filter Menu Histori'}
                  className="min-h-[40px] w-full sm:w-auto rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-teal-700 focus:outline-none"
                >
                  <option value="SEMUA">{isEn ? 'All Records' : 'Semua Data'}</option>
                  <option value="iuran">{getAuditEntityLabel('iuran', lang)}</option>
                  <option value="kas_masuk">{getAuditEntityLabel('kas_masuk', lang)}</option>
                  <option value="kas_keluar">{getAuditEntityLabel('kas_keluar', lang)}</option>
                  <option value="warga">{getAuditEntityLabel('warga', lang)}</option>
                  <option value="pengaturan">{getAuditEntityLabel('pengaturan', lang)}</option>
                </select>

                <div className="relative w-full sm:flex-1 min-w-0">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isEn
                        ? 'Search admin, unit, or change summary...'
                        : 'Cari admin, unit, atau ringkasan perubahan...'
                    }
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {filteredAuditLogs.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                {isEn ? 'No change history recorded yet.' : 'Belum ada catatan histori perubahan data.'}
              </div>
            ) : (
              <>
                {/* Mobile History Cards */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {filteredAuditLogs.map((log) => (
                    <div key={log.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-teal-800">
                          {getAuditEntityLabel(log.entity, lang)} ·{' '}
                          {getAuditActionLabel(log.action, lang).toUpperCase()}
                        </span>
                        <span className="font-mono-tabular text-slate-500">
                          {formatTimestampId(log.timestamp, lang)}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-900">{log.summary}</div>
                      {log.details && <div className="text-xs text-slate-600">{log.details}</div>}
                      <div className="text-[11px] text-slate-500">
                        Admin: <span className="font-medium text-slate-700">{log.actorEmail}</span>
                        {log.targetId ? ` · ID: ${log.targetId}` : ''}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop History Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="px-4 py-3">{isEn ? 'Time' : 'Waktu'}</th>
                        <th className="px-4 py-3">Admin</th>
                        <th className="px-4 py-3">{isEn ? 'Section / Action' : 'Data / Aksi'}</th>
                        <th className="px-4 py-3">Target</th>
                        <th className="px-4 py-3">
                          {isEn ? 'Change Summary' : 'Ringkasan Perubahan'}
                        </th>
                        <th className="px-4 py-3">{isEn ? 'Details' : 'Detail'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredAuditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600 whitespace-nowrap">
                            {formatTimestampId(log.timestamp, lang)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                            {log.actorEmail}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            <span className="font-semibold text-slate-900">
                              {getAuditEntityLabel(log.entity, lang)}
                            </span>{' '}
                            <span className="text-slate-500">
                              · {getAuditActionLabel(log.action, lang)}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-700 whitespace-nowrap">
                            {log.targetId || '-'}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-900">
                            {log.summary}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {log.details || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {/* TAB 7: PENGATURAN / SETTINGS */}
        {appState.isPengurus && activeTab === 'pengaturan' && (
          <SettingsPanel
            state={appState}
            activeUsername={adminUser?.username ?? null}
            activeDisplayName={adminUser?.displayName ?? null}
            activeRole={appState.pengurusRole ?? adminUser?.role ?? null}
            adminUsers={adminUsers}
            hasEnvAdmin={hasEnvAdmin}
            lang={lang}
            onSaveSettings={handleSaveSettings}
            onCreateAdminUser={handleCreateAdminUser}
            onChangeAdminPassword={handleChangeAdminPassword}
            onChangeUserRole={handleChangeUserRole}
            onDeleteAdminUser={handleDeleteAdminUser}
            onOpenCategoryManager={(type) => setCatManager({ open: true, type })}
            onAdminLogout={handleAdminLogout}
          />
        )}
      </main>

      <footer className="mx-auto max-w-[1360px] border-t border-slate-200 px-4 py-5 pb-20 md:pb-6 text-xs text-slate-500 sm:px-6 flex flex-wrap items-center justify-between gap-2">
        <span>
          {isEn
            ? 'Dinaya Garden City Residents Association'
            : 'Paguyuban Warga Dinaya Garden City'}
        </span>
        <span>
          {isEn ? 'Treasurer' : 'Bendahara'}: {appState.settings.treasurerName}
        </span>
      </footer>

      {/* Mobile Fixed Bottom Thumb Navigation Bar (visible to Admin & Pengurus with all 7 tabs) */}
      {appState.isPengurus && (
        <nav
          aria-label={isEn ? 'Mobile bottom navigation' : 'Navigasi bawah mobile'}
          className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-7 border-t border-slate-200 bg-white/95 backdrop-blur-md lg:hidden"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setTxCategoryFilter('SEMUA');
                  setSearchQuery('');
                }}
                className={`flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium cursor-pointer ${
                  active ? 'text-teal-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="w-full truncate text-center leading-tight">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      )}

      <OfflineIndicator lang={lang} />

      {/* Modals */}
      <SpreadsheetModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        state={appState}
        adminUsername={adminUser?.username ?? null}
        hasSessionToken={Boolean(accessToken)}
        lang={lang}
        onCredentialLogin={handleCredentialLogin}
        onFirstAdminSetup={handleFirstAdminSetup}
        onAdminLogout={handleAdminLogout}
      />

      <TransactionModal
        open={txModalOpen}
        initialType={txModalType}
        kasMasukCategories={appState.settings.kasMasukCategories}
        kasKeluarCategories={appState.settings.kasKeluarCategories}
        lang={lang}
        onClose={() => setTxModalOpen(false)}
        onOpenCategoryManager={(t) => setCatManager({ open: true, type: t })}
        onSubmit={handleAddTransactionSubmit}
      />

      <CategoryManagerModal
        open={catManager.open}
        initialType={catManager.type}
        kasMasukCategories={appState.settings.kasMasukCategories}
        kasKeluarCategories={appState.settings.kasKeluarCategories}
        canDelete={isAdmin}
        lang={lang}
        onClose={() => setCatManager((prev) => ({ ...prev, open: false }))}
        onSaveCategories={handleSaveCategories}
      />

      <DuesPayModal
        open={Boolean(duesPayTarget)}
        resident={duesPayTarget}
        defaultAmount={appState.settings.monthlyDuesAmount}
        initialMonthsCount={duesPayInitialMonths}
        duesPayments={appState.duesPayments}
        lang={lang}
        onClose={() => setDuesPayTarget(null)}
        onConfirmPay={handlePayDuesSubmit}
      />

      <DuesDefaultModal
        open={duesDefaultModalOpen}
        currentDefaultAmount={appState.settings.monthlyDuesAmount}
        lang={lang}
        onClose={() => setDuesDefaultModalOpen(false)}
        onSaveDefaultAmount={handleSaveDefaultDuesAmount}
      />

      <DuesNotificationModal
        open={notificationModalOpen}
        selectedPeriod={selectedPeriod}
        items={arrearsNotifications}
        settings={appState.settings}
        isPengurus={appState.isPengurus}
        lang={lang}
        onClose={() => setNotificationModalOpen(false)}
        onPayResident={(resident, monthsCount) => {
          setDuesPayInitialMonths(monthsCount);
          setDuesPayTarget(resident);
        }}
        onOpenBilling={(payload) => setBillingModalPayload(payload)}
      />

      <BillingModal
        open={Boolean(billingModalPayload)}
        payload={billingModalPayload}
        lang={lang}
        onClose={() => setBillingModalPayload(null)}
      />

      <ResidentModal
        open={residentModal.open}
        mode={residentModal.mode}
        resident={residentModal.resident}
        duesPayments={appState.duesPayments}
        year={selectedYear}
        isPengurus={appState.isPengurus}
        lang={lang}
        onClose={() => setResidentModal({ open: false, mode: 'view', resident: null })}
        onSaveResident={handleSaveResident}
      />

      <CashBreakdownModal
        key={`breakdown-${cashBreakdown.mode}-${cashBreakdown.open}`}
        open={cashBreakdown.open}
        mode={cashBreakdown.mode}
        selectedPeriod={selectedPeriod}
        transactions={appState.transactions}
        isPengurus={appState.isPengurus}
        lang={lang}
        onClose={() => setCashBreakdown((prev) => ({ ...prev, open: false }))}
        onNavigateLedger={(tab, category) => {
          if (!appState.isPengurus) return;
          setActiveTab(tab);
          setTxCategoryFilter(category ?? 'SEMUA');
        }}
      />

      <BlockDetailModal
        open={Boolean(selectedBlockModal)}
        blok={selectedBlockModal}
        selectedPeriod={selectedPeriod}
        residents={appState.residents}
        duesPayments={appState.duesPayments}
        isPengurus={appState.isPengurus}
        lang={lang}
        onClose={() => setSelectedBlockModal(null)}
        onPayDues={(resident) => {
          setDuesPayInitialMonths(arrearsMap.get(resident.id)?.unpaidMonths.length ?? 1);
          setDuesPayTarget(resident);
        }}
        onOpenInvoice={openInvoiceForResident}
        onOpenReceipt={openReceiptForPayment}
        onOpenFullBlockInIuran={(blok) => {
          setSelectedBlock(blok);
          setDuesFilter('semua');
          setDuesViewMode('bulanan');
          setActiveTab('iuran');
        }}
      />

      <ConfirmDialog
        state={confirmState}
        lang={lang}
        onClose={() => {
          if (!confirmState?.busy) setConfirmState(null);
        }}
      />
    </div>
  );
}
