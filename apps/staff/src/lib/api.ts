import { ACCESS_REASON_HEADER, type AuthUser } from '@wellmora/shared';

/**
 * API client. Calls go to /api/* on this origin (Next rewrites them to the API), so the refresh
 * token is a first-party httpOnly cookie. The short-lived access token is kept in memory only.
 */

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let refreshing: Promise<AuthUser | null> | null = null;
let onSignedOut: (() => void) | null = null;

export const setSignedOutHandler = (fn: () => void) => {
  onSignedOut = fn;
};

interface Session {
  accessToken: string;
  user: AuthUser;
}

async function parse(res: Response) {
  const text = await res.text();
  const body = text ? JSON.parse(text) : {};
  if (!res.ok) throw new ApiError(res.status, body?.error?.code ?? 'ERROR', body?.error?.message ?? res.statusText);
  return body;
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ email, password }),
  });
  const body = (await parse(res)) as Session;
  accessToken = body.accessToken;
  return body.user;
}

/** Uses the refresh cookie to get a new access token. Shared between concurrent callers. */
export function refreshSession(): Promise<AuthUser | null> {
  refreshing ??= fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'include',
    body: '{}',
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const body = (await res.json()) as Session;
      accessToken = body.accessToken;
      return body.user;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export async function logout() {
  await fetch('/api/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: '{}' }).catch(() => undefined);
  accessToken = null;
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Reason for viewing a patient record; written to the audit log. */
  reason?: string;
}

export async function api<T>(path: string, opts: ApiOptions = {}, retry = true): Promise<T> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (opts.reason) headers[ACCESS_REASON_HEADER] = opts.reason;
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? 'GET',
    headers,
    credentials: 'include',
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && retry) {
    const user = await refreshSession();
    if (user) return api<T>(path, opts, false);
    onSignedOut?.();
  }
  return parse(res) as Promise<T>;
}
