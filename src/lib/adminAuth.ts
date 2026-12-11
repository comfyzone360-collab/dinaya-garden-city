import type { PublicAdminUser, PublicAppState, UserRole } from '../types.ts';

export interface AdminSessionUser {
  username: string;
  displayName: string;
  role: UserRole;
}

export interface AuthStatusResponse {
  hasAdmins: boolean;
  hasEnvAdmin: boolean;
}

interface AuthLoginResponse {
  token: string;
  user: AdminSessionUser;
  state: PublicAppState;
  adminUsers?: PublicAdminUser[];
  error?: string;
}

let cachedAccessToken: string | null = null;
let cachedAdminUser: AdminSessionUser | null = null;

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCachedAdminUser(): AdminSessionUser | null {
  return cachedAdminUser;
}

export function clearCachedAccessToken(): void {
  cachedAccessToken = null;
  cachedAdminUser = null;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch('/api/auth/status');
  if (!res.ok) {
    return { hasAdmins: true, hasEnvAdmin: false };
  }
  return (await res.json()) as AuthStatusResponse;
}

export async function setupFirstAdmin(input: {
  username: string;
  displayName: string;
  password: string;
}): Promise<AuthLoginResponse> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const json = (await res.json()) as AuthLoginResponse;
  if (!res.ok || !json.token) {
    throw new Error(json.error || 'Gagal membuat akun admin.');
  }
  cachedAccessToken = json.token;
  cachedAdminUser = json.user;
  return json;
}

export async function loginWithCredentials(input: {
  username: string;
  password: string;
}): Promise<AuthLoginResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const json = (await res.json()) as AuthLoginResponse;
  if (!res.ok || !json.token) {
    throw new Error(json.error || 'Username atau password salah.');
  }
  cachedAccessToken = json.token;
  cachedAdminUser = json.user;
  return json;
}

export function logoutAdminSession(): void {
  cachedAccessToken = null;
  cachedAdminUser = null;
}
