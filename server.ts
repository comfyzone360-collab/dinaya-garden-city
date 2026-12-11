import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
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
} from './server/sheetsService.ts';
import { DEFAULT_APPS_SCRIPT_URL, type PersistedStore } from './shared/storeUtils.ts';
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
} from './shared/authUtils.ts';
import { appendAuditLog, getStore, saveStore, toClientState } from './server/store.ts';
import type {
  AdminUserRecord,
  CashTransaction,
  DuesPayment,
  PaymentMethod,
  PublicAdminUser,
  Resident,
  UserRole,
} from './src/types.ts';

dotenv.config();

const PORT = 3000;
const app = express();

app.use(express.json({ limit: '256kb' }));

// SSE clients for real-time citizen transparency
const sseClients = new Set<Response>();

function broadcastStateChanged(): void {
  const payload = `data: ${JSON.stringify({ type: 'state_changed', timestamp: new Date().toISOString() })}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': ping\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25000);

interface VerifiedAdminUser {
  email: string;
  name: string;
  role: UserRole;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
let runtimeSessionSecret: string | null = null;

function getSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  if (!runtimeSessionSecret) {
    runtimeSessionSecret = generateRuntimeSecretHex();
  }
  return runtimeSessionSecret;
}

function getEnvAdminCredentials(): { username: string; password: string } | null {
  const password = (process.env.ADMIN_PASSWORD || process.env.PENGURUS_PASSCODE || '').trim();
  if (!password) return null;
  const rawUser = normalizeUsername(process.env.ADMIN_USERNAME || 'admin');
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

async function verifySessionBearerToken(
  req: Request,
  store: PersistedStore,
): Promise<{ token: string; user: VerifiedAdminUser } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 4096) {
    return null;
  }

  const verified = await verifySessionToken(token, getSessionSecret());
  if (!verified) {
    return null;
  }

  const envAdmin = getEnvAdminCredentials();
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
  req: Request,
  res: Response,
): Promise<{ token: string; user: VerifiedAdminUser } | null> {
  const store = getStore();
  const auth = await verifySessionBearerToken(req, store);
  if (!auth) {
    res.status(401).json({
      error: 'Sesi login tidak valid atau telah berakhir. Silakan login kembali.',
      code: 'AUTH_REQUIRED',
    });
    return null;
  }
  return auth;
}

async function requireAdmin(
  req: Request,
  res: Response,
): Promise<{ token: string; user: VerifiedAdminUser } | null> {
  const auth = await requirePengurus(req, res);
  if (!auth) return null;
  if (auth.user.role !== 'admin') {
    res.status(403).json({
      error: 'Akses ditolak. Fitur ini hanya untuk Admin.',
      code: 'ADMIN_REQUIRED',
    });
    return null;
  }
  return auth;
}

function isValidDate(str: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function isValidPeriod(str: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(str);
}

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function parsePositiveAmount(val: unknown): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num) || num <= 0 || num > 1_000_000_000) {
    return null;
  }
  return Math.round(num);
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

  // Merge any newly added sheet accounts without overwriting pending local edits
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

// SSE stream
app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);
  sseClients.add(res);
  req.on('close', () => {
    sseClients.delete(res);
  });
});

// Public / Authenticated state endpoint (PII redacted unless verified pengurus)
app.get('/api/state', async (req, res) => {
  const store = getStore();
  const forceSync = req.query.refresh === '1';
  if (await syncStateWithAppsScriptIfDue(store, DEFAULT_APPS_SCRIPT_URL, forceSync)) {
    saveStore(store);
  }
  const auth = await verifySessionBearerToken(req, store);
  const isPengurus = Boolean(auth);
  const pengurusEmail = auth?.user.email ?? null;
  const pengurusRole = auth?.user.role ?? null;
  res.json(toClientState(store, isPengurus, pengurusEmail, pengurusRole));
});

// Username & Password Auth Endpoints
app.get('/api/auth/status', async (_req, res) => {
  const store = getStore();
  const envAdmin = getEnvAdminCredentials();
  if (!envAdmin && (store.adminUsers ?? []).length === 0) {
    if (await hydrateAdminUsersIfEmpty(store)) {
      saveStore(store);
    }
  }
  res.json({
    hasAdmins: (store.adminUsers ?? []).length > 0 || Boolean(envAdmin),
    hasEnvAdmin: Boolean(envAdmin),
  });
});

app.post('/api/auth/setup', async (req, res) => {
  const store = getStore();
  const envAdmin = getEnvAdminCredentials();
  if (!envAdmin && (store.adminUsers ?? []).length === 0) {
    if (await hydrateAdminUsersIfEmpty(store)) {
      saveStore(store);
    }
  }
  if (envAdmin || (store.adminUsers ?? []).length > 0) {
    res.status(409).json({
      error: 'Akun admin sudah terdaftar. Silakan login menggunakan username dan password.',
    });
    return;
  }

  const username = normalizeUsername(req.body?.username);
  const displayName = cleanStr(req.body?.displayName, 80) || username;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!isValidUsername(username)) {
    res.status(400).json({
      error: 'Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, tanda hubung, atau @.',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({
      error: 'Password minimal 6 karakter.',
    });
    return;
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
      writeAdminUsersTabToSheet('dny.setup', spreadsheetId, store.adminUsers ?? [], store.auditLogs),
    'dny.setup',
  );
  saveStore(store);

  const token = await signSessionToken(
    { username, displayName, role: 'admin', exp: Date.now() + SESSION_TTL_MS },
    getSessionSecret(),
  );
  res.json({
    token,
    user: { username, displayName, role: 'admin' },
    state: toClientState(store, true, username, 'admin'),
    adminUsers: toPublicAdminUsers(store.adminUsers),
  });
});

app.post('/api/auth/login', async (req, res) => {
  const username = normalizeUsername(req.body?.username);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const store = getStore();
  const envAdmin = getEnvAdminCredentials();

  if (envAdmin && username === envAdmin.username) {
    if (!timingSafeEqualStrings(password, envAdmin.password)) {
      res.status(401).json({ error: 'Username atau password salah.' });
      return;
    }
    const token = await signSessionToken(
      {
        username: envAdmin.username,
        displayName: envAdmin.username,
        role: 'admin',
        exp: Date.now() + SESSION_TTL_MS,
      },
      getSessionSecret(),
    );
    res.json({
      token,
      user: { username: envAdmin.username, displayName: envAdmin.username, role: 'admin' },
      state: toClientState(store, true, envAdmin.username, 'admin'),
    });
    return;
  }

  // Always check latest Akun_Pengurus from Google Sheets so logins stay authoritative
  if (await syncAdminUsersFromSheet(store, true)) {
    saveStore(store);
  }

  const found = (store.adminUsers ?? []).find((u) => u.username === username);
  if (!found) {
    res.status(401).json({ error: 'Username atau password salah.' });
    return;
  }

  const valid = await verifyPassword(password, found.salt, found.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'Username atau password salah.' });
    return;
  }

  const userRole: UserRole = found.role === 'pengurus' ? 'pengurus' : 'admin';
  const token = await signSessionToken(
    {
      username: found.username,
      displayName: found.displayName || found.username,
      role: userRole,
      exp: Date.now() + SESSION_TTL_MS,
    },
    getSessionSecret(),
  );
  res.json({
    token,
    user: {
      username: found.username,
      displayName: found.displayName || found.username,
      role: userRole,
    },
    state: toClientState(store, true, found.username, userRole),
  });
});

app.get('/api/auth/users', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;
  const store = getStore();
  if (await syncAdminUsersFromSheet(store, true)) {
    saveStore(store);
  }
  const envAdmin = getEnvAdminCredentials();
  res.json({
    users: toPublicAdminUsers(store.adminUsers ?? []),
    hasEnvAdmin: Boolean(envAdmin),
  });
});

app.post('/api/auth/users', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const username = normalizeUsername(req.body?.username);
  const displayName = cleanStr(req.body?.displayName, 80) || username;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const role: UserRole = normalizeUserRole(req.body?.role, 'pengurus');

  if (!isValidUsername(username)) {
    res.status(400).json({
      error: 'Username minimal 3 karakter dan hanya boleh huruf, angka, titik, garis bawah, tanda hubung, atau @.',
    });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }

  const store = getStore();
  const envAdmin = getEnvAdminCredentials();
  const users = [...(store.adminUsers ?? [])];
  if (
    (envAdmin && envAdmin.username === username) ||
    users.some((u) => u.username === username)
  ) {
    res.status(409).json({ error: `Username "${username}" sudah terdaftar.` });
    return;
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
      writeAdminUsersTabToSheet(auth.token, spreadsheetId, store.adminUsers ?? [], store.auditLogs),
    auth.token,
  );
  saveStore(store);
  broadcastStateChanged();
  res.json({ users: toPublicAdminUsers(users) });
});

app.patch('/api/auth/users/:username/password', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const targetUsername = normalizeUsername(req.params.username);
  const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';
  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
    return;
  }

  const store = getStore();
  const users = [...(store.adminUsers ?? [])];
  const idx = users.findIndex((u) => u.username === targetUsername);
  if (idx === -1) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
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
      writeAdminUsersTabToSheet(auth.token, spreadsheetId, store.adminUsers ?? [], store.auditLogs),
    auth.token,
  );
  saveStore(store);
  res.json({ users: toPublicAdminUsers(users) });
});

app.patch('/api/auth/users/:username/role', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const targetUsername = normalizeUsername(req.params.username);
  if (targetUsername === auth.user.email) {
    res.status(400).json({ error: 'Tidak dapat mengubah peran akun yang sedang digunakan.' });
    return;
  }
  const nextRole = normalizeUserRole(req.body?.role, 'pengurus');

  const store = getStore();
  const users = [...(store.adminUsers ?? [])];
  const idx = users.findIndex((u) => u.username === targetUsername);
  if (idx === -1) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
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
      writeAdminUsersTabToSheet(auth.token, spreadsheetId, store.adminUsers ?? [], store.auditLogs),
    auth.token,
  );
  saveStore(store);
  broadcastStateChanged();
  res.json({ users: toPublicAdminUsers(users) });
});

app.delete('/api/auth/users/:username', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const targetUsername = normalizeUsername(req.params.username);
  if (targetUsername === auth.user.email) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }

  const store = getStore();
  const users = [...(store.adminUsers ?? [])];
  if (!users.some((u) => u.username === targetUsername)) {
    res.status(404).json({ error: 'Akun tidak ditemukan.' });
    return;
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
      writeAdminUsersTabToSheet(auth.token, spreadsheetId, store.adminUsers ?? [], store.auditLogs),
    auth.token,
  );
  saveStore(store);
  broadcastStateChanged();
  res.json({ users: toPublicAdminUsers(store.adminUsers) });
});

// Spreadsheet management endpoints
app.post('/api/sheets/create', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const title = cleanStr(req.body?.title, 120) || 'Database Kas Dinaya Garden City';
  const store = getStore();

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
      details: `132 warga · ID: ${created.spreadsheetId}`,
    });
    await writeAuditTabToSheet(auth.token, created.spreadsheetId, store.auditLogs);
    saveStore(store);
    broadcastStateChanged();
    res.json({
      state: toClientState(store, true, auth.user.email, auth.user.role),
      spreadsheet: store.spreadsheet,
    });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status === 401 ? 401 : 502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Gagal membuat Google Spreadsheet. Pastikan izin Google Sheets aktif.',
    });
  }
});

app.post('/api/sheets/connect', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const rawInput = cleanStr(req.body?.spreadsheetUrlOrId, 300);
  const spreadsheetId = extractSpreadsheetId(rawInput);
  if (!spreadsheetId) {
    res.status(400).json({
      error: 'URL atau ID Google Spreadsheet tidak valid.',
    });
    return;
  }

  const store = getStore();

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
        : 'Mengisi data awal 132 warga ke Spreadsheet',
    });
    await writeAuditTabToSheet(auth.token, spreadsheetId, store.auditLogs);

    saveStore(store);
    broadcastStateChanged();
    res.json({
      state: toClientState(store, true, auth.user.email, auth.user.role),
      hadExistingData: sheetData.hadExistingData,
    });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status === 401 ? 401 : status === 403 ? 403 : 502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Gagal menghubungkan Google Spreadsheet.',
    });
  }
});

app.post('/api/sheets/sync', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const store = getStore();
  if (!store.spreadsheet) {
    res.status(400).json({ error: 'Belum ada Google Spreadsheet yang terhubung.' });
    return;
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

    saveStore(store);
    broadcastStateChanged();
    res.json({ state: toClientState(store, true, auth.user.email, auth.user.role) });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status === 401 ? 401 : 502).json({
      error: err instanceof Error ? err.message : 'Gagal sinkronisasi dari Google Sheets.',
    });
  }
});

app.post('/api/sheets/push', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const store = getStore();
  if (!store.spreadsheet) {
    res.status(400).json({ error: 'Belum ada Google Spreadsheet yang terhubung.' });
    return;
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
    saveStore(store);
    broadcastStateChanged();
    res.json({ state: toClientState(store, true, auth.user.email, auth.user.role) });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status === 401 ? 401 : 502).json({
      error: err instanceof Error ? err.message : 'Gagal mengirim data ke Google Sheets.',
    });
  }
});

// Google Apps Script (/exec) integration endpoints
app.post('/api/apps-script/connect', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const rawUrl = cleanStr(req.body?.appsScriptUrl, 500) || DEFAULT_APPS_SCRIPT_URL;
  if (!isValidAppsScriptUrl(rawUrl)) {
    res.status(400).json({
      error: 'URL Google Apps Script tidak valid (harus https://script.google.com/macros/s/.../exec).',
    });
    return;
  }

  const store = getStore();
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

    saveStore(store);
    broadcastStateChanged();
    res.json({
      state: toClientState(store, true, auth.user.email, auth.user.role),
      hadExistingData: pulled.hadExistingData,
    });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status === 403 ? 403 : 502).json({
      error: err instanceof Error ? err.message : 'Gagal menghubungkan Google Apps Script.',
    });
  }
});

app.post('/api/apps-script/pull', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const store = getStore();
  const rawUrl =
    cleanStr(req.body?.appsScriptUrl, 500) ||
    store.spreadsheet?.appsScriptUrl ||
    DEFAULT_APPS_SCRIPT_URL;
  if (!isValidAppsScriptUrl(rawUrl)) {
    res.status(400).json({ error: 'URL Google Apps Script tidak valid.' });
    return;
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

    saveStore(store);
    broadcastStateChanged();
    res.json({ state: toClientState(store, true, auth.user.email, auth.user.role) });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status === 403 ? 403 : 502).json({
      error: err instanceof Error ? err.message : 'Gagal menarik data via Apps Script.',
    });
  }
});

app.post('/api/apps-script/push', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const store = getStore();
  const rawUrl =
    cleanStr(req.body?.appsScriptUrl, 500) ||
    store.spreadsheet?.appsScriptUrl ||
    DEFAULT_APPS_SCRIPT_URL;
  if (!isValidAppsScriptUrl(rawUrl)) {
    res.status(400).json({ error: 'URL Google Apps Script tidak valid.' });
    return;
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

    saveStore(store);
    broadcastStateChanged();
    res.json({ state: toClientState(store, true, auth.user.email, auth.user.role) });
  } catch (err) {
    const status = (err as { status?: number }).status || 500;
    res.status(status === 403 ? 403 : 502).json({
      error: err instanceof Error ? err.message : 'Gagal mengirim data via Apps Script.',
    });
  }
});

// Pay one or multiple monthly resident dues (supports arrears / tunggakan) or unpay a single month
app.post('/api/dues/toggle', async (req, res) => {
  const auth = await requirePengurus(req, res);
  if (!auth) return;

  const residentId = cleanStr(req.body?.residentId, 32);
  const action = req.body?.action === 'unpay' ? 'unpay' : 'pay';
  if (action === 'unpay' && auth.user.role !== 'admin') {
    res.status(403).json({
      error: 'Akses ditolak. Hanya Admin yang dapat membatalkan atau menghapus pembayaran iuran.',
      code: 'ADMIN_REQUIRED',
    });
    return;
  }
  const method: PaymentMethod = req.body?.method === 'Tunai' ? 'Tunai' : 'Transfer';
  const note = cleanStr(req.body?.note, 200);
  const paidAt = cleanStr(req.body?.paidAt, 10) || new Date().toISOString().slice(0, 10);

  const rawPeriods: string[] = Array.isArray(req.body?.periods)
    ? (req.body.periods as unknown[]).map((p) => cleanStr(p, 10)).filter(Boolean)
    : req.body?.period
      ? [cleanStr(req.body.period, 10)]
      : [];

  const uniquePeriods = Array.from(new Set(rawPeriods)).slice(0, 24);

  if (
    !residentId ||
    uniquePeriods.length === 0 ||
    !uniquePeriods.every(isValidPeriod) ||
    !isValidDate(paidAt)
  ) {
    res.status(400).json({ error: 'Data warga atau periode iuran tidak valid.' });
    return;
  }

  const store = getStore();
  const resident = store.residents.find((r) => r.id === residentId);
  if (!resident) {
    res.status(404).json({ error: 'Data warga tidak ditemukan.' });
    return;
  }

  const createdPayments: DuesPayment[] = [];

  if (action === 'unpay') {
    const targetPeriod = uniquePeriods[0];
    const existing = store.duesPayments.find(
      (d) => d.residentId === residentId && d.period === targetPeriod,
    );
    if (!existing) {
      res.status(404).json({ error: 'Catatan pembayaran periode ini tidak ditemukan.' });
      return;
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
      res.status(409).json({ error: 'Seluruh bulan yang dipilih sudah tercatat lunas.' });
      return;
    }

    const customAmountPerMonth =
      req.body?.amount !== undefined
        ? parsePositiveAmount(req.body.amount)
        : store.settings.monthlyDuesAmount;

    if (!customAmountPerMonth) {
      res.status(400).json({ error: 'Nominal iuran harus lebih dari 0.' });
      return;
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
        method,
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
        method,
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
      details: `Bulan: ${periodsToPay.sort().join(', ')} · Total: Rp ${totalPaid.toLocaleString('id-ID')} (${method})`,
    });
  }

  await syncStoreSafely(
    store,
    (spreadsheetId) => writeLedgerTabsToSheet(auth.token, spreadsheetId, store),
    auth.token,
  );

  saveStore(store);
  broadcastStateChanged();
  res.json({
    state: toClientState(store, true, auth.user.email, auth.user.role),
    createdPayments,
  });
});

// Add Cash Inflow / Outflow transaction (supports manual/custom categories)
app.post('/api/transactions', async (req, res) => {
  const auth = await requirePengurus(req, res);
  if (!auth) return;

  const type = req.body?.type === 'keluar' ? 'keluar' : req.body?.type === 'masuk' ? 'masuk' : null;
  const date = cleanStr(req.body?.date, 10);
  const category = cleanStr(req.body?.category, 80);
  const description = cleanStr(req.body?.description, 240);
  const counterparty = cleanStr(req.body?.counterparty, 120);
  const amount = parsePositiveAmount(req.body?.amount);
  const method: PaymentMethod = req.body?.method === 'Tunai' ? 'Tunai' : 'Transfer';
  const saveCategory = Boolean(req.body?.saveCategory);

  if (!type || !isValidDate(date) || !category || !description || !amount) {
    res.status(400).json({
      error: 'Pastikan jenis, tanggal, kategori, keterangan, dan nominal diisi dengan benar.',
    });
    return;
  }

  const store = getStore();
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
    method,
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
    details: `${description} · Rp ${amount.toLocaleString('id-ID')} (${method}) · ${newTx.counterparty}`,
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

  saveStore(store);
  broadcastStateChanged();
  res.json({ state: toClientState(store, true, auth.user.email, auth.user.role), transaction: newTx });
});

// Delete transaction (and linked dues payment if any) — Admin only
app.delete('/api/transactions/:id', async (req, res) => {
  const auth = await requireAdmin(req, res);
  if (!auth) return;

  const txId = cleanStr(req.params.id, 64);
  const store = getStore();
  const existing = store.transactions.find((t) => t.id === txId);
  if (!existing) {
    res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    return;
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

  saveStore(store);
  broadcastStateChanged();
  res.json({ state: toClientState(store, true, auth.user.email, auth.user.role) });
});

// Add or Update Resident
app.post('/api/residents', async (req, res) => {
  const auth = await requirePengurus(req, res);
  if (!auth) return;

  const blok = cleanStr(req.body?.blok, 10).toUpperCase();
  const noRumah = cleanStr(req.body?.noRumah, 10);
  const namaKonsumen = cleanStr(req.body?.namaKonsumen, 120);

  if (!blok || !noRumah || !namaKonsumen) {
    res.status(400).json({ error: 'Blok, nomor rumah, dan nama warga wajib diisi.' });
    return;
  }

  const store = getStore();
  const paddedNum = /^\d+$/.test(noRumah) ? noRumah.padStart(2, '0') : noRumah;
  const id = `${blok}-${paddedNum}`;
  if (store.residents.some((r) => r.id === id)) {
    res.status(409).json({ error: `Rumah ${id} sudah ada dalam daftar warga.` });
    return;
  }

  const nextNo = store.residents.reduce((max, r) => Math.max(max, r.no), 0) + 1;
  const newResident: Resident = {
    id,
    no: nextNo,
    blok,
    noRumah,
    namaKonsumen,
    noHp: cleanStr(req.body?.noHp, 40),
    namaPasangan: cleanStr(req.body?.namaPasangan, 120),
    noHpPasangan: cleanStr(req.body?.noHpPasangan, 40),
    bidangPekerjaan: cleanStr(req.body?.bidangPekerjaan, 80),
    statusRumah: cleanStr(req.body?.statusRumah, 40) || 'Dihuni Pemilik',
    namaPengontrak: cleanStr(req.body?.namaPengontrak, 120),
    masaKontrak: cleanStr(req.body?.masaKontrak, 40),
    noHpPengontrak: cleanStr(req.body?.noHpPengontrak, 40),
    isActive: req.body?.isActive !== false,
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

  saveStore(store);
  broadcastStateChanged();
  res.json({ state: toClientState(store, true, auth.user.email, auth.user.role), resident: newResident });
});

app.patch('/api/residents/:id', async (req, res) => {
  const auth = await requirePengurus(req, res);
  if (!auth) return;

  const residentId = cleanStr(req.params.id, 32);
  const store = getStore();
  const idx = store.residents.findIndex((r) => r.id === residentId);
  if (idx === -1) {
    res.status(404).json({ error: 'Warga tidak ditemukan.' });
    return;
  }

  const current = store.residents[idx];
  const updated: Resident = {
    ...current,
    namaKonsumen: cleanStr(req.body?.namaKonsumen, 120) || current.namaKonsumen,
    noHp: req.body?.noHp !== undefined ? cleanStr(req.body.noHp, 40) : current.noHp,
    namaPasangan:
      req.body?.namaPasangan !== undefined
        ? cleanStr(req.body.namaPasangan, 120)
        : current.namaPasangan,
    noHpPasangan:
      req.body?.noHpPasangan !== undefined
        ? cleanStr(req.body.noHpPasangan, 40)
        : current.noHpPasangan,
    statusRumah:
      req.body?.statusRumah !== undefined
        ? cleanStr(req.body.statusRumah, 40) || 'Dihuni Pemilik'
        : current.statusRumah,
    namaPengontrak:
      req.body?.namaPengontrak !== undefined
        ? cleanStr(req.body.namaPengontrak, 120)
        : current.namaPengontrak,
    masaKontrak:
      req.body?.masaKontrak !== undefined
        ? cleanStr(req.body.masaKontrak, 40)
        : current.masaKontrak,
    noHpPengontrak:
      req.body?.noHpPengontrak !== undefined
        ? cleanStr(req.body.noHpPengontrak, 40)
        : current.noHpPengontrak,
    isActive: req.body?.isActive !== undefined ? Boolean(req.body.isActive) : current.isActive,
  };

  const changes: string[] = [];
  if (updated.namaKonsumen !== current.namaKonsumen) changes.push(`Nama: ${current.namaKonsumen} → ${updated.namaKonsumen}`);
  if (updated.statusRumah !== current.statusRumah) changes.push(`Status: ${current.statusRumah} → ${updated.statusRumah}`);
  if (updated.namaPengontrak !== current.namaPengontrak) changes.push(`Pengontrak: ${updated.namaPengontrak || '-'}`);
  if (updated.noHp !== current.noHp || updated.noHpPengontrak !== current.noHpPengontrak) changes.push('No. HP diperbarui');
  if (updated.isActive !== current.isActive) changes.push(`Aktif iuran: ${updated.isActive ? 'Ya' : 'Tidak'}`);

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

  saveStore(store);
  broadcastStateChanged();
  res.json({ state: toClientState(store, true, auth.user.email, auth.user.role), resident: updated });
});

// Update community settings (dues amount, treasurer, bank info, allowed pengurus emails)
app.patch('/api/settings', async (req, res) => {
  const auth = await requirePengurus(req, res);
  if (!auth) return;

  const store = getStore();
  const monthlyDuesAmount =
    req.body?.monthlyDuesAmount !== undefined
      ? parsePositiveAmount(req.body.monthlyDuesAmount)
      : store.settings.monthlyDuesAmount;

  if (!monthlyDuesAmount) {
    res.status(400).json({ error: 'Nominal iuran bulanan harus lebih dari 0.' });
    return;
  }

  const isAdminUser = auth.user.role === 'admin';
  const cleanCats = (raw: unknown, fallback: string[]): string[] => {
    if (!Array.isArray(raw)) return fallback;
    const cleaned = raw
      .map((c) => cleanStr(c, 80))
      .filter(Boolean);
    if (cleaned.length === 0) return fallback;
    const merged = isAdminUser ? cleaned : [...fallback, ...cleaned];
    return Array.from(new Set(merged)).slice(0, 30);
  };

  store.settings = {
    communityName:
      cleanStr(req.body?.communityName, 80) || store.settings.communityName,
    monthlyDuesAmount,
    treasurerName:
      req.body?.treasurerName !== undefined
        ? cleanStr(req.body.treasurerName, 80)
        : store.settings.treasurerName,
    bankInfo:
      req.body?.bankInfo !== undefined
        ? cleanStr(req.body.bankInfo, 160)
        : store.settings.bankInfo,
    kasMasukCategories: cleanCats(
      req.body?.kasMasukCategories,
      store.settings.kasMasukCategories,
    ),
    kasKeluarCategories: cleanCats(
      req.body?.kasKeluarCategories,
      store.settings.kasKeluarCategories,
    ),
    updatedAt: new Date().toISOString(),
  };

  if (isAdminUser && store.spreadsheet && Array.isArray(req.body?.allowedEmails)) {
    const cleanedEmails = (req.body.allowedEmails as unknown[])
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

  saveStore(store);
  broadcastStateChanged();
  res.json({
    state: toClientState(store, true, auth.user.email, auth.user.role),
    allowedEmails: store.spreadsheet?.allowedEmails ?? [],
  });
});

app.get('/api/pengurus/meta', async (req, res) => {
  const auth = await requirePengurus(req, res);
  if (!auth) return;
  const store = getStore();
  if (auth.user.role === 'admin' && (await syncAdminUsersFromSheet(store, true))) {
    saveStore(store);
  }
  const envAdmin = getEnvAdminCredentials();
  res.json({
    role: auth.user.role,
    allowedEmails: store.spreadsheet?.allowedEmails ?? [auth.user.email],
    adminUsers: auth.user.role === 'admin' ? toPublicAdminUsers(store.adminUsers ?? []) : [],
    hasEnvAdmin: Boolean(envAdmin),
  });
});

async function startServer() {
  const httpServer = http.createServer(app);

  // Block direct public download of the raw seed CSV containing resident phone numbers
  app.use('/assets/aistudio', (_req, res) => {
    res.status(404).end();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Dinaya Garden City server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
