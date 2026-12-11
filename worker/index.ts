import {
  createDinayaSpreadsheet,
  ensureSpreadsheetTabs,
  extractSpreadsheetId,
  fetchAdminUsersFromAppsScript,
  isValidAppsScriptUrl,
  pullStoreFromAppsScript,
  pushAdminUsersToAppsScript,
  pushStoreToAppsScript,
  readStoreFromSheet,
  syncStateWithAppsScriptIfDue,
  writeAdminUsersTabToSheet,
  writeAllStoreTabsToSheet,
  writeAuditTabToSheet,
  writeLedgerTabsToSheet,
  writeResidentsTabToSheet,
  writeSettingsTabToSheet,
} from '../server/sheetsService.ts';
import { parseResidentsCsv } from '../shared/csvParser.ts';
import {
  DEFAULT_APPS_SCRIPT_URL,
  appendAuditLog,
  createDefaultStoreFromResidents,
  normalizeLoadedStore,
  toClientState,
  type PersistedStore,
} from '../shared/storeUtils.ts';
import {
  generateRuntimeSecretHex,
  hashPassword,
  isValidUsername,
  normalizeUserRole,
  normalizeUsername,
  signSessionToken,
  timingSafeEqualStrings,
  verifyPassword,
  verifySessionToken,
} from '../shared/authUtils.ts';
import type {
  AdminUserRecord,
  CashTransaction,
  DuesPayment,
  PaymentMethod,
  PublicAdminUser,
  Resident,
  UserRole,
} from '../src/types.ts';

interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface AssetFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  DINAYA_KV?: KVNamespace;
  ASSETS: AssetFetcher;
  SESSION_SECRET?: string;
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD?: string;
  PENGURUS_PASSCODE?: string;
}

interface VerifiedAdminUser {
  email: string;
  name: string;
  role: UserRole;
}

const KV_STORE_KEY = 'dinaya_store_v1';
const MAX_JSON_BYTES = 262_144;
const SEED_CSV_PATH = '/assets/aistudio/Data_Warga_Dinaya_Garden_City_de72e015.csv';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
let runtimeSessionSecret: string | null = null;

function getSessionSecret(env: Env): string {
  const fromEnv = (env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  if (!runtimeSessionSecret) {
    runtimeSessionSecret = generateRuntimeSecretHex();
  }
  return runtimeSessionSecret;
}

function getEnvAdminCredentials(env: Env): { username: string; password: string } | null {
  const password = (env.ADMIN_PASSWORD || env.PENGURUS_PASSCODE || '').trim();
  if (!password) return null;
  const rawUser = normalizeUsername(env.ADMIN_USERNAME || 'admin');
  return {
    username: isValidUsername(rawUser) ? rawUser : 'admin',
    password,
  };
}

function toPublicAdminUsers(users: AdminUserRecord[] = []): PublicAdminUser[] {
  return users.map((u) => ({
    username: u.username,
    displayName: u.displayName,
    role: u.role === 'pengurus' ? 'pengurus' : 'admin',
    createdAt: u.createdAt,
  }));
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidDate(str: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function isValidPeriod(str: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(str);
}

function parsePositiveAmount(val: unknown): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num <= 0 || num > 1_000_000_000) {
    return null;
  }
  return Math.round(num);
}

async function parseJsonBody(
  request: Request,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; response: Response }> {
  const contentLen = request.headers.get('content-length');
  if (contentLen && Number.parseInt(contentLen, 10) > MAX_JSON_BYTES) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Ukuran payload terlalu besar.' }, 413),
    };
  }

  try {
    const raw = await request.text();
    if (!raw) {
      return { ok: true, data: {} };
    }
    if (raw.length > MAX_JSON_BYTES) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Ukuran payload terlalu besar.' }, 413),
      };
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Format JSON tidak valid.' }, 400),
      };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'Payload JSON tidak dapat dibaca.' }, 400),
    };
  }
}

async function loadSeedResidents(env: Env): Promise<Resident[]> {
  try {
    const res = await env.ASSETS.fetch(new Request(`https://assets.local${SEED_CSV_PATH}`));
    if (!res.ok) return [];
    const csvText = await res.text();
    return parseResidentsCsv(csvText);
  } catch {
    return [];
  }
}

async function getKvStore(env: Env): Promise<PersistedStore> {
  if (!env.DINAYA_KV) {
    throw new Error('Cloudflare KV binding DINAYA_KV belum dikonfigurasi.');
  }
  const raw = await env.DINAYA_KV.get(KV_STORE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<PersistedStore>;
      if (Array.isArray(parsed.residents) && parsed.residents.length > 0) {
        return normalizeLoadedStore(parsed, parsed.residents);
      }
      const fallbackResidents = await loadSeedResidents(env);
      const normalized = normalizeLoadedStore(parsed, fallbackResidents);
      await saveKvStore(env, normalized);
      return normalized;
    } catch {
      // Fall through to seed reset if stored JSON is corrupted
    }
  }

  const seedResidents = await loadSeedResidents(env);
  const store = createDefaultStoreFromResidents(seedResidents);
  await saveKvStore(env, store);
  return store;
}

async function saveKvStore(env: Env, store: PersistedStore): Promise<void> {
  if (!env.DINAYA_KV) {
    throw new Error('Cloudflare KV binding DINAYA_KV belum dikonfigurasi.');
  }
  await env.DINAYA_KV.put(KV_STORE_KEY, JSON.stringify(store));
}

async function verifySessionBearerToken(
  request: Request,
  store: PersistedStore,
  env: Env,
): Promise<{ token: string; user: VerifiedAdminUser } | null> {
  const authHeader = request.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 4096) {
    return null;
  }

  const verified = await verifySessionToken(token, getSessionSecret(env));
  if (!verified) {
    return null;
  }

  const envAdmin = getEnvAdminCredentials(env);
  if (envAdmin && verified.username === envAdmin.username) {
    return {
      token,
      user: {
        email: envAdmin.username,
        name: verified.displayName || envAdmin.username,
        role: 'admin',
      },
    };
  }

  const matched = (store.adminUsers ?? []).find((u) => u.username === verified.username);
  if (!matched) {
    return null;
  }

  return {
    token,
    user: {
      email: matched.username,
      name: matched.displayName || matched.username,
      role: matched.role === 'pengurus' ? 'pengurus' : 'admin',
    },
  };
}

async function requirePengurus(
  request: Request,
  store: PersistedStore,
  env: Env,
): Promise<
  | { ok: true; token: string; user: VerifiedAdminUser }
  | { ok: false; response: Response }
> {
  const auth = await verifySessionBearerToken(request, store, env);
  if (!auth) {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: 'Sesi login tidak valid atau telah berakhir. Silakan login kembali.',
          code: 'AUTH_REQUIRED',
        },
        401,
      ),
    };
  }
  return { ok: true, token: auth.token, user: auth.user };
}

async function requireAdmin(
  request: Request,
  store: PersistedStore,
  env: Env,
): Promise<
  | { ok: true; token: string; user: VerifiedAdminUser }
  | { ok: false; response: Response }
> {
  const auth = await requirePengurus(request, store, env);
  if (!auth.ok) return auth;
  if (auth.user.role !== 'admin') {
    return {
      ok: false,
      response: jsonResponse(
        {
          error: 'Akses ditolak. Fitur ini hanya untuk Admin.',
          code: 'ADMIN_REQUIRED',
        },
        403,
      ),
    };
  }
  return auth;
}

async function syncStoreSafely(
  store: PersistedStore,
  directWriter: (spreadsheetId: string) => Promise<void>,
  token?: string,
): Promise<void> {
  if (!store.spreadsheet) return;
  try {
    if (token && !token.startsWith('dny.') && store.spreadsheet.spreadsheetId) {
      await directWriter(store.spreadsheet.spreadsheetId);
      store.spreadsheet.lastSyncedAt = new Date().toISOString();
      store.spreadsheet.lastSyncError = '';
      store.spreadsheet.hasPendingSync = false;
      return;
    }
  } catch (err) {
    console.warn('[sheets-sync] Direct sync skipped:', err instanceof Error ? err.message : err);
  }

  const appsScriptUrl = store.spreadsheet.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL;
  if (isValidAppsScriptUrl(appsScriptUrl)) {
    try {
      const pushed = await pushStoreToAppsScript(appsScriptUrl, store, 20000);
      store.spreadsheet.lastSyncedAt = pushed.syncedAt;
      store.spreadsheet.lastSyncError = '';
      store.spreadsheet.hasPendingSync = false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      store.spreadsheet.lastSyncError = msg;
      store.spreadsheet.hasPendingSync = true;
      console.warn('[sheets-sync] Apps Script fallback skipped:', msg);
    }
  }
}

async function syncUsersSafely(
  store: PersistedStore,
  directWriter: (spreadsheetId: string) => Promise<void>,
  token?: string,
): Promise<void> {
  if (!store.spreadsheet) return;
  try {
    if (token && !token.startsWith('dny.') && store.spreadsheet.spreadsheetId) {
      await directWriter(store.spreadsheet.spreadsheetId);
      store.spreadsheet.lastSyncedAt = new Date().toISOString();
      store.spreadsheet.lastSyncError = '';
      store.spreadsheet.hasPendingSync = false;
      return;
    }
  } catch (err) {
    console.warn('[sheets-sync] Direct user sync skipped:', err instanceof Error ? err.message : err);
  }

  const appsScriptUrl = store.spreadsheet.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL;
  if (isValidAppsScriptUrl(appsScriptUrl)) {
    try {
      const syncedAt = await pushAdminUsersToAppsScript(
        appsScriptUrl,
        store.adminUsers ?? [],
        store.auditLogs,
        15000,
      );
      store.spreadsheet.lastSyncedAt = syncedAt;
      store.spreadsheet.lastSyncError = '';
      store.spreadsheet.hasPendingSync = false;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      store.spreadsheet.lastSyncError = msg;
      store.spreadsheet.hasPendingSync = true;
      console.warn('[sheets-sync] Apps Script user sync skipped:', msg);
    }
  }
}

async function syncAdminUsersFromSheet(
  store: PersistedStore,
  forceRefresh = false,
): Promise<boolean> {
  if (!forceRefresh && (store.adminUsers ?? []).length > 0) return false;
  const appsScriptUrl = store.spreadsheet?.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL;
  if (!isValidAppsScriptUrl(appsScriptUrl)) return false;

  const remote = await fetchAdminUsersFromAppsScript(appsScriptUrl, 15000);
  if (!remote.ok || remote.users.length === 0) return false;

  if (!store.spreadsheet?.hasPendingSync) {
    store.adminUsers = remote.users;
    if (store.spreadsheet) {
      store.spreadsheet.lastSyncError = '';
    }
    return true;
  }

  const existing = [...(store.adminUsers ?? [])];
  let changed = false;
  for (const u of remote.users) {
    if (!existing.some((e) => e.username === u.username)) {
      existing.push(u);
      changed = true;
    }
  }
  if (changed) {
    store.adminUsers = existing;
  }
  return changed;
}

async function hydrateAdminUsersIfEmpty(store: PersistedStore): Promise<boolean> {
  return syncAdminUsersFromSheet(store, false);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    // Never serve raw seed CSV (which contains resident phone numbers) to unauthenticated public callers
    if (pathname.startsWith('/assets/aistudio/')) {
      return new Response('Not found', { status: 404 });
    }

    if (!pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (pathname === '/api/stream' && method === 'GET') {
      const payload =
        `retry: 25000\n` +
        `data: ${JSON.stringify({ type: 'state_changed', timestamp: new Date().toISOString() })}\n\n`;
      return new Response(payload, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-store',
        },
      });
    }

    if (!env.DINAYA_KV) {
      return jsonResponse(
        {
          error:
            'Binding Cloudflare KV (DINAYA_KV) belum dikonfigurasi pada pengaturan Worker.',
        },
        503,
      );
    }

    let store: PersistedStore;
    try {
      store = await getKvStore(env);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Gagal membaca penyimpanan KV.' },
        500,
      );
    }

    if (pathname === '/api/state' && method === 'GET') {
      const forceSync = url.searchParams.get('refresh') === '1';
      if (await syncStateWithAppsScriptIfDue(store, DEFAULT_APPS_SCRIPT_URL, forceSync)) {
        await saveKvStore(env, store);
      }
      const auth = await verifySessionBearerToken(request, store, env);
      const isPengurus = Boolean(auth);
      const pengurusEmail = auth?.user.email ?? null;
      const pengurusRole = auth?.user.role ?? null;
      return jsonResponse(toClientState(store, isPengurus, pengurusEmail, pengurusRole));
    }

    if (pathname === '/api/auth/status' && method === 'GET') {
      const envAdmin = getEnvAdminCredentials(env);
      if (!envAdmin && (store.adminUsers ?? []).length === 0) {
        if (await hydrateAdminUsersIfEmpty(store)) {
          await saveKvStore(env, store);
        }
      }
      return jsonResponse({
        hasAdmins: (store.adminUsers ?? []).length > 0 || Boolean(envAdmin),
        hasEnvAdmin: Boolean(envAdmin),
      });
    }

    if (pathname === '/api/auth/setup' && method === 'POST') {
      const envAdmin = getEnvAdminCredentials(env);
      if (!envAdmin && (store.adminUsers ?? []).length === 0) {
        if (await hydrateAdminUsersIfEmpty(store)) {
          await saveKvStore(env, store);
        }
      }
      if (envAdmin || (store.adminUsers ?? []).length > 0) {
        return jsonResponse(
          { error: 'Akun admin sudah terdaftar. Silakan login menggunakan username dan password.' },
          409,
        );
      }
      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.data;

      const username = normalizeUsername(body.username);
      const displayName = cleanStr(body.displayName, 80) || username;
      const password = typeof body.password === 'string' ? body.password : '';

      if (!isValidUsername(username)) {
        return jsonResponse(
          {
            error:
              'Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, tanda hubung, atau @.',
          },
          400,
        );
      }
      if (password.length < 6 || password.length > 128) {
        return jsonResponse({ error: 'Password minimal 6 karakter.' }, 400);
      }

      const { saltHex, hashHex } = await hashPassword(password);
      const now = new Date().toISOString();
      const newAdmin: AdminUserRecord = {
        username,
        displayName,
        passwordHash: hashHex,
        salt: saltHex,
        role: 'admin',
        createdAt: now,
        updatedAt: now,
      };
      store.adminUsers = [newAdmin];
      appendAuditLog(store, {
        actorEmail: username,
        entity: 'pengaturan',
        action: 'tambah',
        targetId: username,
        summary: `Membuat akun admin pertama (${username})`,
        details: `Nama tampilan: ${displayName} · Peran: admin`,
      });
      await syncUsersSafely(
        store,
        (spreadsheetId) =>
          writeAdminUsersTabToSheet(
            'dny.setup',
            spreadsheetId,
            store.adminUsers ?? [],
            store.auditLogs,
          ),
        'dny.setup',
      );
      await saveKvStore(env, store);

      const token = await signSessionToken(
        { username, displayName, role: 'admin', exp: Date.now() + SESSION_TTL_MS },
        getSessionSecret(env),
      );
      return jsonResponse({
        token,
        user: { username, displayName, role: 'admin' },
        state: toClientState(store, true, username, 'admin'),
        adminUsers: toPublicAdminUsers(store.adminUsers),
      });
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.data;

      const username = normalizeUsername(body.username);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!username || !password) {
        return jsonResponse({ error: 'Username dan password wajib diisi.' }, 400);
      }

      const envAdmin = getEnvAdminCredentials(env);
      if (envAdmin && username === envAdmin.username) {
        if (!timingSafeEqualStrings(password, envAdmin.password)) {
          return jsonResponse({ error: 'Username atau password salah.' }, 401);
        }
        const token = await signSessionToken(
          {
            username: envAdmin.username,
            displayName: envAdmin.username,
            role: 'admin',
            exp: Date.now() + SESSION_TTL_MS,
          },
          getSessionSecret(env),
        );
        return jsonResponse({
          token,
          user: { username: envAdmin.username, displayName: envAdmin.username, role: 'admin' },
          state: toClientState(store, true, envAdmin.username, 'admin'),
        });
      }

      // Always check latest Akun_Pengurus from Google Sheets so logins stay authoritative
      if (await syncAdminUsersFromSheet(store, true)) {
        await saveKvStore(env, store);
      }

      const found = (store.adminUsers ?? []).find((u) => u.username === username);
      if (!found) {
        return jsonResponse({ error: 'Username atau password salah.' }, 401);
      }
      const valid = await verifyPassword(password, found.salt, found.passwordHash);
      if (!valid) {
        return jsonResponse({ error: 'Username atau password salah.' }, 401);
      }

      const userRole: UserRole = found.role === 'pengurus' ? 'pengurus' : 'admin';
      const token = await signSessionToken(
        {
          username: found.username,
          displayName: found.displayName || found.username,
          role: userRole,
          exp: Date.now() + SESSION_TTL_MS,
        },
        getSessionSecret(env),
      );
      return jsonResponse({
        token,
        user: {
          username: found.username,
          displayName: found.displayName || found.username,
          role: userRole,
        },
        state: toClientState(store, true, found.username, userRole),
      });
    }

    if (pathname === '/api/auth/users' && method === 'GET') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;
      if (await syncAdminUsersFromSheet(store, true)) {
        await saveKvStore(env, store);
      }
      const envAdmin = getEnvAdminCredentials(env);
      return jsonResponse({
        users: toPublicAdminUsers(store.adminUsers ?? []),
        hasEnvAdmin: Boolean(envAdmin),
      });
    }

    if (pathname === '/api/auth/users' && method === 'POST') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;
      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.data;

      const username = normalizeUsername(body.username);
      const displayName = cleanStr(body.displayName, 80) || username;
      const password = typeof body.password === 'string' ? body.password : '';
      const role: UserRole = normalizeUserRole(body.role, 'pengurus');
      if (!isValidUsername(username)) {
        return jsonResponse(
          {
            error:
              'Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, tanda hubung, atau @.',
          },
          400,
        );
      }
      if (password.length < 6 || password.length > 128) {
        return jsonResponse({ error: 'Password minimal 6 karakter.' }, 400);
      }

      const envAdmin = getEnvAdminCredentials(env);
      const users = [...(store.adminUsers ?? [])];
      if (
        (envAdmin && envAdmin.username === username) ||
        users.some((u) => u.username === username)
      ) {
        return jsonResponse({ error: `Username "${username}" sudah terdaftar.` }, 409);
      }

      const { saltHex, hashHex } = await hashPassword(password);
      const now = new Date().toISOString();
      users.push({
        username,
        displayName,
        passwordHash: hashHex,
        salt: saltHex,
        role,
        createdAt: now,
        updatedAt: now,
      });
      store.adminUsers = users;
      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: 'pengaturan',
        action: 'tambah',
        targetId: username,
        summary: `Menambah akun ${role} (${username})`,
        details: `Nama: ${displayName} · Peran: ${role}`,
      });
      await syncUsersSafely(
        store,
        (spreadsheetId) =>
          writeAdminUsersTabToSheet(
            auth.token,
            spreadsheetId,
            store.adminUsers ?? [],
            store.auditLogs,
          ),
        auth.token,
      );
      await saveKvStore(env, store);
      return jsonResponse({ users: toPublicAdminUsers(users) });
    }

    if (
      pathname.startsWith('/api/auth/users/') &&
      pathname.endsWith('/password') &&
      method === 'PATCH'
    ) {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;
      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;

      const rawUser = pathname.slice('/api/auth/users/'.length, -'/password'.length);
      const targetUsername = normalizeUsername(decodeURIComponent(rawUser));
      const newPassword = typeof parsed.data.password === 'string' ? parsed.data.password : '';
      if (newPassword.length < 6 || newPassword.length > 128) {
        return jsonResponse({ error: 'Password baru minimal 6 karakter.' }, 400);
      }

      const users = [...(store.adminUsers ?? [])];
      const idx = users.findIndex((u) => u.username === targetUsername);
      if (idx === -1) {
        return jsonResponse({ error: 'Akun tidak ditemukan.' }, 404);
      }

      const { saltHex, hashHex } = await hashPassword(newPassword);
      users[idx] = {
        ...users[idx],
        passwordHash: hashHex,
        salt: saltHex,
        updatedAt: new Date().toISOString(),
      };
      store.adminUsers = users;
      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: 'pengaturan',
        action: 'ubah',
        targetId: targetUsername,
        summary: `Memperbarui password akun (${targetUsername})`,
        details: 'Password diperbarui oleh admin',
      });
      await syncUsersSafely(
        store,
        (spreadsheetId) =>
          writeAdminUsersTabToSheet(
            auth.token,
            spreadsheetId,
            store.adminUsers ?? [],
            store.auditLogs,
          ),
        auth.token,
      );
      await saveKvStore(env, store);
      return jsonResponse({ users: toPublicAdminUsers(users) });
    }

    if (
      pathname.startsWith('/api/auth/users/') &&
      pathname.endsWith('/role') &&
      method === 'PATCH'
    ) {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;
      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;

      const rawUser = pathname.slice('/api/auth/users/'.length, -'/role'.length);
      const targetUsername = normalizeUsername(decodeURIComponent(rawUser));
      if (targetUsername === auth.user.email) {
        return jsonResponse(
          { error: 'Tidak dapat mengubah peran akun yang sedang digunakan.' },
          400,
        );
      }
      const nextRole = normalizeUserRole(parsed.data.role, 'pengurus');

      const users = [...(store.adminUsers ?? [])];
      const idx = users.findIndex((u) => u.username === targetUsername);
      if (idx === -1) {
        return jsonResponse({ error: 'Akun tidak ditemukan.' }, 404);
      }

      users[idx] = {
        ...users[idx],
        role: nextRole,
        updatedAt: new Date().toISOString(),
      };
      store.adminUsers = users;
      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: 'pengaturan',
        action: 'ubah',
        targetId: targetUsername,
        summary: `Mengubah peran akun (${targetUsername}) menjadi ${nextRole}`,
        details: `Peran baru: ${nextRole}`,
      });
      await syncUsersSafely(
        store,
        (spreadsheetId) =>
          writeAdminUsersTabToSheet(
            auth.token,
            spreadsheetId,
            store.adminUsers ?? [],
            store.auditLogs,
          ),
        auth.token,
      );
      await saveKvStore(env, store);
      return jsonResponse({ users: toPublicAdminUsers(users) });
    }

    if (pathname.startsWith('/api/auth/users/') && method === 'DELETE') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      const rawUser = pathname.slice('/api/auth/users/'.length);
      const targetUsername = normalizeUsername(decodeURIComponent(rawUser));
      if (targetUsername === auth.user.email) {
        return jsonResponse({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' }, 400);
      }

      const users = [...(store.adminUsers ?? [])];
      if (!users.some((u) => u.username === targetUsername)) {
        return jsonResponse({ error: 'Akun tidak ditemukan.' }, 404);
      }

      store.adminUsers = users.filter((u) => u.username !== targetUsername);
      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: 'pengaturan',
        action: 'hapus',
        targetId: targetUsername,
        summary: `Menghapus akun (${targetUsername})`,
        details: 'Akses login dicabut oleh admin',
      });
      await syncUsersSafely(
        store,
        (spreadsheetId) =>
          writeAdminUsersTabToSheet(
            auth.token,
            spreadsheetId,
            store.adminUsers ?? [],
            store.auditLogs,
          ),
        auth.token,
      );
      await saveKvStore(env, store);
      return jsonResponse({ users: toPublicAdminUsers(store.adminUsers) });
    }

    if (pathname === '/api/pengurus/meta' && method === 'GET') {
      const auth = await requirePengurus(request, store, env);
      if (!auth.ok) return auth.response;
      if (auth.user.role === 'admin' && (await syncAdminUsersFromSheet(store, true))) {
        await saveKvStore(env, store);
      }
      const envAdmin = getEnvAdminCredentials(env);
      return jsonResponse({
        role: auth.user.role,
        allowedEmails: store.spreadsheet?.allowedEmails ?? [auth.user.email],
        adminUsers: auth.user.role === 'admin' ? toPublicAdminUsers(store.adminUsers ?? []) : [],
        hasEnvAdmin: Boolean(envAdmin),
      });
    }

    if (pathname === '/api/sheets/create' && method === 'POST') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;

      const title = cleanStr(parsed.data.title, 120) || 'Database Kas Dinaya Garden City';
      try {
        const created = await createDinayaSpreadsheet(auth.token, title, store);
        const now = new Date().toISOString();
        const nextAllowed = Array.from(
          new Set([
            auth.user.email.toLowerCase(),
            ...(store.spreadsheet?.allowedEmails ?? []),
          ]),
        );
        store.spreadsheet = {
          spreadsheetId: created.spreadsheetId,
          spreadsheetUrl: created.spreadsheetUrl,
          title: created.title,
          linkedByEmail: auth.user.email,
          allowedEmails: nextAllowed,
          lastSyncedAt: now,
        };
        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'spreadsheet',
          action: 'tambah',
          targetId: created.spreadsheetId,
          summary: `Membuat Google Spreadsheet "${created.title}"`,
          details: `${store.residents.length} warga · ID: ${created.spreadsheetId}`,
        });
        await writeAuditTabToSheet(auth.token, created.spreadsheetId, store.auditLogs);
        await saveKvStore(env, store);
        return jsonResponse({
          state: toClientState(store, true, auth.user.email, auth.user.role),
          spreadsheet: store.spreadsheet,
        });
      } catch (err) {
        const status = (err as { status?: number }).status || 500;
        return jsonResponse(
          {
            error:
              err instanceof Error
                ? err.message
                : 'Gagal membuat Google Spreadsheet. Pastikan izin Google Sheets aktif.',
          },
          status === 401 ? 401 : 502,
        );
      }
    }

    if (pathname === '/api/sheets/connect' && method === 'POST') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;

      const rawInput = cleanStr(parsed.data.spreadsheetUrlOrId, 300);
      const spreadsheetId = extractSpreadsheetId(rawInput);
      if (!spreadsheetId) {
        return jsonResponse({ error: 'URL atau ID Google Spreadsheet tidak valid.' }, 400);
      }

      try {
        const meta = await ensureSpreadsheetTabs(auth.token, spreadsheetId);
        const sheetData = await readStoreFromSheet(auth.token, spreadsheetId, store);

        if (!sheetData.hadExistingData) {
          await writeAllStoreTabsToSheet(auth.token, spreadsheetId, store);
        } else {
          store.residents = sheetData.residents;
          store.duesPayments = sheetData.duesPayments;
          store.transactions = sheetData.transactions;
          store.auditLogs = sheetData.auditLogs;
          store.settings = sheetData.settings;
          if (sheetData.adminUsers.length > 0) {
            store.adminUsers = sheetData.adminUsers;
          }
        }

        const now = new Date().toISOString();
        const nextAllowed = Array.from(
          new Set([
            auth.user.email.toLowerCase(),
            ...(store.spreadsheet?.allowedEmails ?? []),
          ]),
        );

        store.spreadsheet = {
          spreadsheetId,
          spreadsheetUrl:
            meta.spreadsheetUrl ||
            `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
          title: meta.properties?.title || 'Google Spreadsheet Dinaya Garden City',
          linkedByEmail: auth.user.email,
          allowedEmails: nextAllowed,
          lastSyncedAt: now,
        };

        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'spreadsheet',
          action: 'sinkron',
          targetId: spreadsheetId,
          summary: `Menghubungkan Google Spreadsheet "${store.spreadsheet.title}"`,
          details: sheetData.hadExistingData
            ? `Memuat ${store.residents.length} warga, ${store.transactions.length} transaksi`
            : `Mengisi data awal ${store.residents.length} warga ke Spreadsheet`,
        });
        await writeAuditTabToSheet(auth.token, spreadsheetId, store.auditLogs);
        await saveKvStore(env, store);
        return jsonResponse({
          state: toClientState(store, true, auth.user.email, auth.user.role),
          hadExistingData: sheetData.hadExistingData,
        });
      } catch (err) {
        const status = (err as { status?: number }).status || 500;
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menghubungkan Google Spreadsheet.',
          },
          status === 401 ? 401 : status === 403 ? 403 : 502,
        );
      }
    }

    if (pathname === '/api/sheets/sync' && method === 'POST') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      if (!store.spreadsheet) {
        return jsonResponse({ error: 'Belum ada Google Spreadsheet yang terhubung.' }, 400);
      }

      try {
        await ensureSpreadsheetTabs(auth.token, store.spreadsheet.spreadsheetId);
        const sheetData = await readStoreFromSheet(
          auth.token,
          store.spreadsheet.spreadsheetId,
          store,
        );
        store.residents = sheetData.residents;
        store.duesPayments = sheetData.duesPayments;
        store.transactions = sheetData.transactions;
        store.auditLogs = sheetData.auditLogs;
        store.settings = sheetData.settings;
        if (sheetData.adminUsers.length > 0) {
          store.adminUsers = sheetData.adminUsers;
        }
        store.spreadsheet.lastSyncedAt = new Date().toISOString();

        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'spreadsheet',
          action: 'sinkron',
          targetId: store.spreadsheet.spreadsheetId,
          summary: 'Menarik data terbaru dari Google Sheets',
          details: `${store.residents.length} warga · ${store.transactions.length} transaksi · ${store.duesPayments.length} iuran`,
        });
        await writeAuditTabToSheet(auth.token, store.spreadsheet.spreadsheetId, store.auditLogs);
        await saveKvStore(env, store);
        return jsonResponse({ state: toClientState(store, true, auth.user.email, auth.user.role) });
      } catch (err) {
        const status = (err as { status?: number }).status || 500;
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal sinkronisasi dari Google Sheets.',
          },
          status === 401 ? 401 : 502,
        );
      }
    }

    if (pathname === '/api/sheets/push' && method === 'POST') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      if (!store.spreadsheet) {
        return jsonResponse({ error: 'Belum ada Google Spreadsheet yang terhubung.' }, 400);
      }

      try {
        await ensureSpreadsheetTabs(auth.token, store.spreadsheet.spreadsheetId);
        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'spreadsheet',
          action: 'sinkron',
          targetId: store.spreadsheet.spreadsheetId,
          summary: 'Mengirim ulang seluruh data aplikasi ke Google Sheets',
          details: `${store.residents.length} warga · ${store.transactions.length} transaksi`,
        });
        await writeAllStoreTabsToSheet(auth.token, store.spreadsheet.spreadsheetId, store);
        store.spreadsheet.lastSyncedAt = new Date().toISOString();
        await saveKvStore(env, store);
        return jsonResponse({ state: toClientState(store, true, auth.user.email, auth.user.role) });
      } catch (err) {
        const status = (err as { status?: number }).status || 500;
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal mengirim data ke Google Sheets.',
          },
          status === 401 ? 401 : 502,
        );
      }
    }

    if (pathname === '/api/apps-script/connect' && method === 'POST') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;

      const rawUrl = cleanStr(parsed.data.appsScriptUrl, 500) || DEFAULT_APPS_SCRIPT_URL;
      if (!isValidAppsScriptUrl(rawUrl)) {
        return jsonResponse(
          {
            error:
              'URL Google Apps Script tidak valid (harus https://script.google.com/macros/s/.../exec).',
          },
          400,
        );
      }

      try {
        const pulled = await pullStoreFromAppsScript(rawUrl, store);
        if (!pulled.hadExistingData) {
          await pushStoreToAppsScript(rawUrl, store);
        } else {
          store.residents = pulled.residents;
          store.duesPayments = pulled.duesPayments;
          store.transactions = pulled.transactions;
          store.auditLogs = pulled.auditLogs;
          store.settings = pulled.settings;
          if (pulled.adminUsers.length > 0) {
            store.adminUsers = pulled.adminUsers;
          }
        }

        const now = new Date().toISOString();
        const nextAllowed = Array.from(
          new Set([
            auth.user.email.toLowerCase(),
            ...(store.spreadsheet?.allowedEmails ?? []),
          ]),
        );

        store.spreadsheet = {
          spreadsheetId: pulled.spreadsheetId || store.spreadsheet?.spreadsheetId || '',
          spreadsheetUrl: pulled.spreadsheetUrl || store.spreadsheet?.spreadsheetUrl || '',
          title: pulled.title || store.spreadsheet?.title || 'Google Spreadsheet Dinaya Garden City',
          linkedByEmail: auth.user.email,
          allowedEmails: nextAllowed,
          lastSyncedAt: now,
          appsScriptUrl: rawUrl,
        };

        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'spreadsheet',
          action: 'sinkron',
          targetId: pulled.spreadsheetId || 'apps-script',
          summary: 'Menghubungkan Web App Google Apps Script',
          details: pulled.hadExistingData
            ? `Memuat ${store.residents.length} warga, ${store.transactions.length} transaksi`
            : `Mengirim data awal ${store.residents.length} warga via Apps Script`,
        });
        await pushStoreToAppsScript(rawUrl, store);
        await saveKvStore(env, store);

        return jsonResponse({
          state: toClientState(store, true, auth.user.email, auth.user.role),
          hadExistingData: pulled.hadExistingData,
        });
      } catch (err) {
        const status = (err as { status?: number }).status || 500;
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menghubungkan Google Apps Script.',
          },
          status === 403 ? 403 : 502,
        );
      }
    }

    if (pathname === '/api/apps-script/pull' && method === 'POST') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;

      const rawUrl =
        cleanStr(parsed.data.appsScriptUrl, 500) ||
        store.spreadsheet?.appsScriptUrl ||
        DEFAULT_APPS_SCRIPT_URL;
      if (!isValidAppsScriptUrl(rawUrl)) {
        return jsonResponse({ error: 'URL Google Apps Script tidak valid.' }, 400);
      }

      try {
        const pulled = await pullStoreFromAppsScript(rawUrl, store);
        store.residents = pulled.residents;
        store.duesPayments = pulled.duesPayments;
        store.transactions = pulled.transactions;
        store.auditLogs = pulled.auditLogs;
        store.settings = pulled.settings;
        if (pulled.adminUsers.length > 0) {
          store.adminUsers = pulled.adminUsers;
        }

        const now = new Date().toISOString();
        const nextAllowed = Array.from(
          new Set([
            auth.user.email.toLowerCase(),
            ...(store.spreadsheet?.allowedEmails ?? []),
          ]),
        );

        store.spreadsheet = {
          spreadsheetId: pulled.spreadsheetId || store.spreadsheet?.spreadsheetId || '',
          spreadsheetUrl: pulled.spreadsheetUrl || store.spreadsheet?.spreadsheetUrl || '',
          title: pulled.title || store.spreadsheet?.title || 'Google Spreadsheet Dinaya Garden City',
          linkedByEmail: store.spreadsheet?.linkedByEmail || auth.user.email,
          allowedEmails: nextAllowed,
          lastSyncedAt: now,
          appsScriptUrl: rawUrl,
          lastSheetPullAt: now,
          lastSyncError: '',
          hasPendingSync: false,
        };

        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'spreadsheet',
          action: 'sinkron',
          targetId: store.spreadsheet.spreadsheetId || 'apps-script',
          summary: 'Menarik data terbaru via Google Apps Script',
          details: `${store.residents.length} warga · ${store.transactions.length} transaksi · ${store.duesPayments.length} iuran`,
        });
        await pushStoreToAppsScript(rawUrl, store);
        await saveKvStore(env, store);

        return jsonResponse({ state: toClientState(store, true, auth.user.email, auth.user.role) });
      } catch (err) {
        const status = (err as { status?: number }).status || 500;
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal menarik data via Apps Script.',
          },
          status === 403 ? 403 : 502,
        );
      }
    }

    if (pathname === '/api/apps-script/push' && method === 'POST') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;

      const rawUrl =
        cleanStr(parsed.data.appsScriptUrl, 500) ||
        store.spreadsheet?.appsScriptUrl ||
        DEFAULT_APPS_SCRIPT_URL;
      if (!isValidAppsScriptUrl(rawUrl)) {
        return jsonResponse({ error: 'URL Google Apps Script tidak valid.' }, 400);
      }

      try {
        const nextAllowed = Array.from(
          new Set([
            auth.user.email.toLowerCase(),
            ...(store.spreadsheet?.allowedEmails ?? []),
          ]),
        );
        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'spreadsheet',
          action: 'sinkron',
          targetId: store.spreadsheet?.spreadsheetId || 'apps-script',
          summary: 'Mengirim seluruh data aplikasi via Google Apps Script',
          details: `${store.residents.length} warga · ${store.transactions.length} transaksi`,
        });
        const pushed = await pushStoreToAppsScript(rawUrl, store);
        store.spreadsheet = {
          spreadsheetId: pushed.spreadsheetId || store.spreadsheet?.spreadsheetId || '',
          spreadsheetUrl: pushed.spreadsheetUrl || store.spreadsheet?.spreadsheetUrl || '',
          title: pushed.title || store.spreadsheet?.title || 'Google Spreadsheet Dinaya Garden City',
          linkedByEmail: store.spreadsheet?.linkedByEmail || auth.user.email,
          allowedEmails: nextAllowed,
          lastSyncedAt: pushed.syncedAt,
          appsScriptUrl: rawUrl,
          lastSheetPullAt: pushed.syncedAt,
          lastSyncError: '',
          hasPendingSync: false,
        };

        await saveKvStore(env, store);
        return jsonResponse({ state: toClientState(store, true, auth.user.email, auth.user.role) });
      } catch (err) {
        const status = (err as { status?: number }).status || 500;
        return jsonResponse(
          {
            error:
              err instanceof Error ? err.message : 'Gagal mengirim data via Apps Script.',
          },
          status === 403 ? 403 : 502,
        );
      }
    }

    if (pathname === '/api/dues/toggle' && method === 'POST') {
      const auth = await requirePengurus(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.data;

      const residentId = cleanStr(body.residentId, 32);
      const action = body.action === 'unpay' ? 'unpay' : 'pay';
      if (action === 'unpay' && auth.user.role !== 'admin') {
        return jsonResponse(
          {
            error: 'Akses ditolak. Hanya Admin yang dapat membatalkan atau menghapus pembayaran iuran.',
            code: 'ADMIN_REQUIRED',
          },
          403,
        );
      }
      const payMethod: PaymentMethod = body.method === 'Tunai' ? 'Tunai' : 'Transfer';
      const note = cleanStr(body.note, 200);
      const paidAt = cleanStr(body.paidAt, 10) || new Date().toISOString().slice(0, 10);

      const rawPeriods: string[] = Array.isArray(body.periods)
        ? body.periods.map((p) => cleanStr(p, 10)).filter(Boolean)
        : body.period
          ? [cleanStr(body.period, 10)]
          : [];

      const uniquePeriods = Array.from(new Set(rawPeriods)).slice(0, 24);

      if (
        !residentId ||
        uniquePeriods.length === 0 ||
        !uniquePeriods.every(isValidPeriod) ||
        !isValidDate(paidAt)
      ) {
        return jsonResponse({ error: 'Data warga atau periode iuran tidak valid.' }, 400);
      }

      const resident = store.residents.find((r) => r.id === residentId);
      if (!resident) {
        return jsonResponse({ error: 'Data warga tidak ditemukan.' }, 404);
      }

      const createdPayments: DuesPayment[] = [];

      if (action === 'unpay') {
        const targetPeriod = uniquePeriods[0];
        const existing = store.duesPayments.find(
          (d) => d.residentId === residentId && d.period === targetPeriod,
        );
        if (!existing) {
          return jsonResponse({ error: 'Catatan pembayaran periode ini tidak ditemukan.' }, 404);
        }
        store.duesPayments = store.duesPayments.filter((d) => d.id !== existing.id);
        store.transactions = store.transactions.filter((t) => t.id !== existing.transactionId);
        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'iuran',
          action: 'batal',
          targetId: resident.id,
          summary: `Membatalkan pembayaran iuran ${resident.id} (${resident.namaPengontrak || resident.namaKonsumen})`,
          details: `Periode: ${targetPeriod} · Nominal: Rp ${existing.amount.toLocaleString('id-ID')}`,
        });
      } else {
        const periodsToPay = uniquePeriods.filter(
          (p) => !store.duesPayments.some((d) => d.residentId === residentId && d.period === p),
        );
        if (periodsToPay.length === 0) {
          return jsonResponse(
            { error: 'Seluruh bulan yang dipilih sudah tercatat lunas.' },
            409,
          );
        }

        const customAmountPerMonth =
          body.amount !== undefined
            ? parsePositiveAmount(body.amount)
            : store.settings.monthlyDuesAmount;

        if (!customAmountPerMonth) {
          return jsonResponse({ error: 'Nominal iuran harus lebih dari 0.' }, 400);
        }

        const now = new Date().toISOString();
        const residentLabel = `Blok ${resident.blok} No.${resident.noRumah} (${resident.namaPengontrak || resident.namaKonsumen})`;

        for (const p of periodsToPay.sort()) {
          const txId = `TX-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
          const duesId = `DUES-${resident.id}-${p}`;

          const newTx: CashTransaction = {
            id: txId,
            type: 'masuk',
            date: paidAt,
            category: 'Iuran Bulanan',
            description: `Iuran kas bulan ${p}${note ? ` - ${note}` : ''}`,
            counterparty: residentLabel,
            amount: customAmountPerMonth,
            method: payMethod,
            residentId: resident.id,
            period: p,
            recordedBy: auth.user.email,
            createdAt: now,
          };

          const newDues: DuesPayment = {
            id: duesId,
            residentId: resident.id,
            period: p,
            amount: customAmountPerMonth,
            paidAt,
            method: payMethod,
            note,
            recordedBy: auth.user.email,
            transactionId: txId,
            createdAt: now,
          };

          store.duesPayments.push(newDues);
          store.transactions.push(newTx);
          createdPayments.push(newDues);
        }

        const totalPaid = customAmountPerMonth * createdPayments.length;
        appendAuditLog(store, {
          actorEmail: auth.user.email,
          entity: 'iuran',
          action: 'bayar',
          targetId: resident.id,
          summary: `Catat bayar iuran ${resident.id} (${resident.namaPengontrak || resident.namaKonsumen})`,
          details: `Bulan: ${periodsToPay.sort().join(', ')} · Total: Rp ${totalPaid.toLocaleString('id-ID')} (${payMethod})`,
        });
      }

      await syncStoreSafely(
        store,
        (spreadsheetId) => writeLedgerTabsToSheet(auth.token, spreadsheetId, store),
        auth.token,
      );

      await saveKvStore(env, store);
      return jsonResponse({
        state: toClientState(store, true, auth.user.email, auth.user.role),
        createdPayments,
      });
    }

    if (pathname === '/api/transactions' && method === 'POST') {
      const auth = await requirePengurus(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.data;

      const type = body.type === 'keluar' ? 'keluar' : body.type === 'masuk' ? 'masuk' : null;
      const date = cleanStr(body.date, 10);
      const category = cleanStr(body.category, 80);
      const description = cleanStr(body.description, 240);
      const counterparty = cleanStr(body.counterparty, 120);
      const amount = parsePositiveAmount(body.amount);
      const txMethod: PaymentMethod = body.method === 'Tunai' ? 'Tunai' : 'Transfer';
      const saveCategory = Boolean(body.saveCategory);

      if (!type || !isValidDate(date) || !category || !description || !amount) {
        return jsonResponse(
          { error: 'Pastikan jenis, tanggal, kategori, keterangan, dan nominal diisi dengan benar.' },
          400,
        );
      }

      let settingsChanged = false;

      if (saveCategory) {
        const list =
          type === 'masuk'
            ? [...store.settings.kasMasukCategories]
            : [...store.settings.kasKeluarCategories];
        if (!list.some((c) => c.toLowerCase() === category.toLowerCase()) && list.length < 30) {
          list.push(category);
          if (type === 'masuk') {
            store.settings.kasMasukCategories = list;
          } else {
            store.settings.kasKeluarCategories = list;
          }
          store.settings.updatedAt = new Date().toISOString();
          settingsChanged = true;
        }
      }

      const newTx: CashTransaction = {
        id: `TX-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        type,
        date,
        category,
        description,
        counterparty: counterparty || (type === 'masuk' ? 'Warga / Umum' : 'Vendor / Pelaksana'),
        amount,
        method: txMethod,
        recordedBy: auth.user.email,
        createdAt: new Date().toISOString(),
      };

      store.transactions.push(newTx);
      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: type === 'masuk' ? 'kas_masuk' : 'kas_keluar',
        action: 'tambah',
        targetId: newTx.id,
        summary: `Catat ${type === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'}: ${category}`,
        details: `${description} · Rp ${amount.toLocaleString('id-ID')} (${txMethod}) · ${newTx.counterparty}`,
      });

      await syncStoreSafely(
        store,
        async (spreadsheetId) => {
          await writeLedgerTabsToSheet(auth.token, spreadsheetId, store);
          if (settingsChanged) {
            await writeSettingsTabToSheet(auth.token, spreadsheetId, store.settings);
          }
        },
        auth.token,
      );

      await saveKvStore(env, store);
      return jsonResponse({
        state: toClientState(store, true, auth.user.email, auth.user.role),
        transaction: newTx,
      });
    }

    if (pathname.startsWith('/api/transactions/') && method === 'DELETE') {
      const auth = await requireAdmin(request, store, env);
      if (!auth.ok) return auth.response;

      const rawId = pathname.slice('/api/transactions/'.length);
      const txId = cleanStr(decodeURIComponent(rawId), 64);
      const existing = store.transactions.find((t) => t.id === txId);
      if (!existing) {
        return jsonResponse({ error: 'Transaksi tidak ditemukan.' }, 404);
      }

      store.transactions = store.transactions.filter((t) => t.id !== txId);
      store.duesPayments = store.duesPayments.filter((d) => d.transactionId !== txId);
      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: existing.type === 'masuk' ? 'kas_masuk' : 'kas_keluar',
        action: 'hapus',
        targetId: existing.id,
        summary: `Hapus ${existing.type === 'masuk' ? 'Kas Masuk' : 'Kas Keluar'}: ${existing.category}`,
        details: `${existing.description} · Rp ${existing.amount.toLocaleString('id-ID')} (${existing.date})`,
      });

      await syncStoreSafely(
        store,
        (spreadsheetId) => writeLedgerTabsToSheet(auth.token, spreadsheetId, store),
        auth.token,
      );

      await saveKvStore(env, store);
      return jsonResponse({ state: toClientState(store, true, auth.user.email, auth.user.role) });
    }

    if (pathname === '/api/residents' && method === 'POST') {
      const auth = await requirePengurus(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.data;

      const blok = cleanStr(body.blok, 10).toUpperCase();
      const noRumah = cleanStr(body.noRumah, 10);
      const namaKonsumen = cleanStr(body.namaKonsumen, 120);

      if (!blok || !noRumah || !namaKonsumen) {
        return jsonResponse({ error: 'Blok, nomor rumah, dan nama warga wajib diisi.' }, 400);
      }

      const paddedNum = /^\d+$/.test(noRumah) ? noRumah.padStart(2, '0') : noRumah;
      const id = `${blok}-${paddedNum}`;
      if (store.residents.some((r) => r.id === id)) {
        return jsonResponse({ error: `Rumah ${id} sudah ada dalam daftar warga.` }, 409);
      }

      const nextNo = store.residents.reduce((max, r) => Math.max(max, r.no), 0) + 1;
      const newResident: Resident = {
        id,
        no: nextNo,
        blok,
        noRumah,
        namaKonsumen,
        noHp: cleanStr(body.noHp, 40),
        namaPasangan: cleanStr(body.namaPasangan, 120),
        noHpPasangan: cleanStr(body.noHpPasangan, 40),
        bidangPekerjaan: cleanStr(body.bidangPekerjaan, 80),
        statusRumah: cleanStr(body.statusRumah, 40) || 'Dihuni Pemilik',
        namaPengontrak: cleanStr(body.namaPengontrak, 120),
        masaKontrak: cleanStr(body.masaKontrak, 40),
        noHpPengontrak: cleanStr(body.noHpPengontrak, 40),
        isActive: body.isActive !== false,
      };

      store.residents.push(newResident);
      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: 'warga',
        action: 'tambah',
        targetId: newResident.id,
        summary: `Tambah data warga unit ${newResident.id} (${newResident.namaKonsumen})`,
        details: `Status: ${newResident.statusRumah}${newResident.namaPengontrak ? ` · Pengontrak: ${newResident.namaPengontrak}` : ''}`,
      });

      await syncStoreSafely(
        store,
        (spreadsheetId) =>
          writeResidentsTabToSheet(auth.token, spreadsheetId, store.residents, store.auditLogs),
        auth.token,
      );

      await saveKvStore(env, store);
      return jsonResponse({
        state: toClientState(store, true, auth.user.email, auth.user.role),
        resident: newResident,
      });
    }

    if (pathname.startsWith('/api/residents/') && method === 'PATCH') {
      const auth = await requirePengurus(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.data;

      const rawId = pathname.slice('/api/residents/'.length);
      const residentId = cleanStr(decodeURIComponent(rawId), 32);
      const idx = store.residents.findIndex((r) => r.id === residentId);
      if (idx === -1) {
        return jsonResponse({ error: 'Warga tidak ditemukan.' }, 404);
      }

      const current = store.residents[idx];
      const updated: Resident = {
        ...current,
        namaKonsumen: cleanStr(body.namaKonsumen, 120) || current.namaKonsumen,
        noHp: body.noHp !== undefined ? cleanStr(body.noHp, 40) : current.noHp,
        namaPasangan:
          body.namaPasangan !== undefined
            ? cleanStr(body.namaPasangan, 120)
            : current.namaPasangan,
        noHpPasangan:
          body.noHpPasangan !== undefined
            ? cleanStr(body.noHpPasangan, 40)
            : current.noHpPasangan,
        statusRumah:
          body.statusRumah !== undefined
            ? cleanStr(body.statusRumah, 40) || 'Dihuni Pemilik'
            : current.statusRumah,
        namaPengontrak:
          body.namaPengontrak !== undefined
            ? cleanStr(body.namaPengontrak, 120)
            : current.namaPengontrak,
        masaKontrak:
          body.masaKontrak !== undefined ? cleanStr(body.masaKontrak, 40) : current.masaKontrak,
        noHpPengontrak:
          body.noHpPengontrak !== undefined
            ? cleanStr(body.noHpPengontrak, 40)
            : current.noHpPengontrak,
        isActive: body.isActive !== undefined ? Boolean(body.isActive) : current.isActive,
      };

      const changes: string[] = [];
      if (updated.namaKonsumen !== current.namaKonsumen) {
        changes.push(`Nama: ${current.namaKonsumen} → ${updated.namaKonsumen}`);
      }
      if (updated.statusRumah !== current.statusRumah) {
        changes.push(`Status: ${current.statusRumah} → ${updated.statusRumah}`);
      }
      if (updated.namaPengontrak !== current.namaPengontrak) {
        changes.push(`Pengontrak: ${updated.namaPengontrak || '-'}`);
      }
      if (updated.noHp !== current.noHp || updated.noHpPengontrak !== current.noHpPengontrak) {
        changes.push('No. HP diperbarui');
      }
      if (updated.isActive !== current.isActive) {
        changes.push(`Aktif iuran: ${updated.isActive ? 'Ya' : 'Tidak'}`);
      }

      store.residents[idx] = updated;
      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: 'warga',
        action: 'ubah',
        targetId: updated.id,
        summary: `Perbarui data warga unit ${updated.id} (${updated.namaKonsumen})`,
        details: changes.join(' · ') || 'Pembaruan profil unit',
      });

      await syncStoreSafely(
        store,
        (spreadsheetId) =>
          writeResidentsTabToSheet(auth.token, spreadsheetId, store.residents, store.auditLogs),
        auth.token,
      );

      await saveKvStore(env, store);
      return jsonResponse({
        state: toClientState(store, true, auth.user.email, auth.user.role),
        resident: updated,
      });
    }

    if (pathname === '/api/settings' && method === 'PATCH') {
      const auth = await requirePengurus(request, store, env);
      if (!auth.ok) return auth.response;

      const parsed = await parseJsonBody(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.data;

      const monthlyDuesAmount =
        body.monthlyDuesAmount !== undefined
          ? parsePositiveAmount(body.monthlyDuesAmount)
          : store.settings.monthlyDuesAmount;

      if (!monthlyDuesAmount) {
        return jsonResponse({ error: 'Nominal iuran bulanan harus lebih dari 0.' }, 400);
      }

      const isAdminUser = auth.user.role === 'admin';
      const cleanCats = (raw: unknown, fallback: string[]): string[] => {
        if (!Array.isArray(raw)) return fallback;
        const cleaned = raw.map((c) => cleanStr(c, 80)).filter(Boolean);
        if (cleaned.length === 0) return fallback;
        const merged = isAdminUser ? cleaned : [...fallback, ...cleaned];
        return Array.from(new Set(merged)).slice(0, 30);
      };

      store.settings = {
        communityName: cleanStr(body.communityName, 80) || store.settings.communityName,
        monthlyDuesAmount,
        treasurerName:
          body.treasurerName !== undefined
            ? cleanStr(body.treasurerName, 80)
            : store.settings.treasurerName,
        bankInfo:
          body.bankInfo !== undefined ? cleanStr(body.bankInfo, 160) : store.settings.bankInfo,
        kasMasukCategories: cleanCats(body.kasMasukCategories, store.settings.kasMasukCategories),
        kasKeluarCategories: cleanCats(
          body.kasKeluarCategories,
          store.settings.kasKeluarCategories,
        ),
        updatedAt: new Date().toISOString(),
      };

      if (isAdminUser && store.spreadsheet && Array.isArray(body.allowedEmails)) {
        const cleanedEmails = body.allowedEmails
          .map((e) => cleanStr(e, 120).toLowerCase())
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
        if (!cleanedEmails.includes(auth.user.email.toLowerCase())) {
          cleanedEmails.unshift(auth.user.email.toLowerCase());
        }
        store.spreadsheet.allowedEmails = Array.from(new Set(cleanedEmails)).slice(0, 20);
      }

      appendAuditLog(store, {
        actorEmail: auth.user.email,
        entity: 'pengaturan',
        action: 'ubah',
        targetId: 'PENGATURAN',
        summary: 'Perbarui pengaturan / kategori / daftar admin',
        details: `Iuran: Rp ${store.settings.monthlyDuesAmount.toLocaleString('id-ID')} · Bendahara: ${store.settings.treasurerName || '-'}`,
      });

      await syncStoreSafely(
        store,
        (spreadsheetId) =>
          writeSettingsTabToSheet(auth.token, spreadsheetId, store.settings, store.auditLogs),
        auth.token,
      );

      await saveKvStore(env, store);
      return jsonResponse({
        state: toClientState(store, true, auth.user.email, auth.user.role),
        allowedEmails: store.spreadsheet?.allowedEmails ?? [],
      });
    }

    return jsonResponse({ error: 'Endpoint API tidak ditemukan.' }, 404);
  },
};
