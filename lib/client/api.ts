'use client';
import { DEMO, demoApi } from '@/lib/client/demo';
import { friendlyMessage } from '@/lib/friendly-error';

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) { super(message); }
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' })
    .then((r) => r.ok).catch(() => false).finally(() => { setTimeout(() => (refreshing = null), 0); });
  return refreshing;
}

export const idemKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export async function api<T = any>(path: string, init: RequestInit & { idempotent?: string } = {}): Promise<T> {
  if (DEMO) {
    try { return (await demoApi(path, init)) as T; }
    catch (e: any) { throw e instanceof ApiError ? e : new ApiError(e.code ?? 'ERROR', e.message ?? 'Request failed', e.status ?? 500); }
  }
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (init.idempotent) headers.set('Idempotency-Key', init.idempotent);
  const go = () => fetch(`/api/v1${path}`, { ...init, headers, credentials: 'include' }).catch(() => { throw new ApiError('NETWORK', friendlyMessage('Failed to fetch'), 0); });
  let res = await go();
  if (res.status === 401 && !path.startsWith('/auth/') && (await refresh())) res = await go();
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { if (!res.ok) throw new ApiError('ERROR', friendlyMessage('Request failed'), res.status); throw new ApiError('ERROR', friendlyMessage('is not valid JSON'), res.status); }
  if (!res.ok) throw new ApiError(data?.code ?? 'ERROR', friendlyMessage(data?.detail, 'Something went wrong. Please try again.'), res.status);
  return data as T;
}
