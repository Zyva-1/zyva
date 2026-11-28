import { ZyvaError } from '@/types';
import { fromHex, toHex } from './sig';

/** Public key from the browser (hex, with or without 0x; some wallets send base64). Always checked against the address by the caller. */
export function parsePub(pk: string | undefined, len: number | number[]): Uint8Array {
  if (!pk) throw new ZyvaError('PUBLIC_KEY_REQUIRED', 'Your wallet did not share its public key. Sign out and in again, then retry.', 422);
  const lens = Array.isArray(len) ? len : [len];
  let b: Uint8Array;
  try {
    b = /^(0x)?[0-9a-fA-F]+$/.test(pk) ? fromHex(pk) : Uint8Array.from(Buffer.from(pk, 'base64'));
  } catch { throw new ZyvaError('PUBLIC_KEY_REQUIRED', 'Invalid public key', 422); }
  if (!lens.includes(b.length)) throw new ZyvaError('PUBLIC_KEY_REQUIRED', 'Invalid public key', 422);
  return b;
}
export const bound = (ok: boolean) => { if (!ok) throw new ZyvaError('WALLET_MISMATCH', 'That public key does not belong to this wallet address', 422); };
export const hexNo0x = (b: Uint8Array) => toHex(b);

export async function jfetch<T>(url: string, init?: RequestInit, what = 'The network'): Promise<T> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000), headers: { accept: 'application/json', ...(init?.body ? { 'content-type': 'application/json' } : {}), ...(init?.headers ?? {}) } });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    if (r.status === 404) throw Object.assign(new Error('not found'), { status: 404 });
    throw new ZyvaError('CHAIN_UNAVAILABLE', `${what} said no (${r.status}) ${t.slice(0, 140)}`.trim(), r.status >= 500 ? 503 : 502);
  }
  return r.json() as Promise<T>;
}
