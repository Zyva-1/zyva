import { NextRequest, NextResponse } from 'next/server';
import { env } from '@/lib/env';

export const runtime = 'nodejs';

/**
 * Read-only Solana RPC for the wallet in the browser (Privy uses it to preview and prepare a transaction before the user approves).
 * Going through here keeps Zyva's private RPC key on the server. Only read methods are allowed: nothing can be sent through this route.
 */
const ALLOWED = new Set([
  'getLatestBlockhash', 'getBalance', 'getAccountInfo', 'getMultipleAccounts', 'getTokenAccountsByOwner', 'getTokenAccountBalance',
  'simulateTransaction', 'getFeeForMessage', 'getBlockHeight', 'getSignatureStatuses', 'getMinimumBalanceForRentExemption',
  'getEpochInfo', 'getSlot', 'getRecentPrioritizationFees', 'getVersion', 'getGenesisHash', 'getBlockTime', 'isBlockhashValid', 'getTransaction',
]);
const hits = new Map<string, { n: number; reset: number }>();
function limited(ip: string): boolean {
  const now = Date.now(), h = hits.get(ip);
  if (!h || h.reset < now) { hits.set(ip, { n: 1, reset: now + 10_000 }); if (hits.size > 5000) hits.clear(); return false; }
  return ++h.n > 60;
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (limited(ip)) return NextResponse.json({ error: 'rate limited' }, { status: 429 });
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'bad request' }, { status: 400 }); }
  const calls = Array.isArray(body) ? body : [body];
  if (!calls.length || calls.length > 20 || calls.some((c) => !c || typeof c.method !== 'string' || !ALLOWED.has(c.method))) {
    return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32601, message: 'Method not allowed' } }, { status: 403 });
  }
  const r = await fetch(env.solanaRpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) })
    .catch(() => null);
  if (!r) return NextResponse.json({ error: 'upstream unavailable' }, { status: 502 });
  return new NextResponse(await r.text(), { status: r.status, headers: { 'content-type': 'application/json' } });
}
