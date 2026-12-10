import type { AuthUser } from '@wellmora/shared';
import { storage } from './storage';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const REFRESH_KEY = 'wm_refresh';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

interface Session {
  accessToken: string;
  refreshToken?: string;
  user: AuthUser;
}

let accessToken: string | null = null;
let refreshing: Promise<AuthUser | null> | null = null;
let onSignedOut: (() => void) | null = null;
export const setSignedOutHandler = (fn: () => void) => {
  onSignedOut = fn;
};

// "x-client: mobile" asks the API to return the refresh token in the body instead of a cookie.
const baseHeaders = { 'content-type': 'application/json', 'x-client': 'mobile' };

async function parse(res: Response) {
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) throw new ApiError(res.status, body?.error?.code ?? 'ERROR', body?.error?.message ?? `Request failed (${res.status})`);
  return body;
}

async function storeSession(s: Session) {
  accessToken = s.accessToken;
  if (s.refreshToken) await storage.set(REFRESH_KEY, s.refreshToken);
  return s.user;
}

export async function login(email: string, password: string) {
  const res = await fetch(`${API_URL}/auth/login`, { method: 'POST', headers: baseHeaders, body: JSON.stringify({ email, password }) });
  return storeSession(await parse(res));
}

export async function register(body: { email: string; password: string; firstName: string; lastName: string; dob: string }) {
  const res = await fetch(`${API_URL}/auth/register`, { method: 'POST', headers: baseHeaders, body: JSON.stringify(body) });
  return storeSession(await parse(res));
}

export function refreshSession(): Promise<AuthUser | null> {
  refreshing ??= (async () => {
    try {
      const refreshToken = await storage.get(REFRESH_KEY);
      if (!refreshToken) return null;
      const res = await fetch(`${API_URL}/auth/refresh`, { method: 'POST', headers: baseHeaders, body: JSON.stringify({ refreshToken }) });
      if (!res.ok) {
        if (res.status === 401) await storage.del(REFRESH_KEY);
        return null;
      }
      return storeSession(await res.json());
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function logout() {
  const refreshToken = await storage.get(REFRESH_KEY);
  await fetch(`${API_URL}/auth/logout`, { method: 'POST', headers: baseHeaders, body: JSON.stringify({ refreshToken: refreshToken ?? undefined }) }).catch(() => undefined);
  await storage.del(REFRESH_KEY);
  accessToken = null;
}

export async function api<T = any>(path: string, opts: { method?: 'GET' | 'POST' | 'PATCH'; body?: unknown } = {}): Promise<T> {
  const doFetch = () =>
    fetch(`${API_URL}${path}`, {
      method: opts.method ?? 'GET',
      headers: { ...baseHeaders, ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  let res = await doFetch();
  if (res.status === 401) {
    const user = await refreshSession();
    if (!user) {
      onSignedOut?.();
      throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in again');
    }
    res = await doFetch();
  }
  return parse(res);
}
