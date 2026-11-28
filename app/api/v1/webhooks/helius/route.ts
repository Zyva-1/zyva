import { timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getUsdPrice } from '@/lib/market-data/dexscreener';
import { parseHeliusBuys } from '@/lib/smart/helius';
import { recordSmartBuy } from '@/lib/smart/signal';

const SOL_MINT = 'So11111111111111111111111111111111111111112';
const safeEq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Helius sends every transaction of the watched wallets here. Set the webhook's "Authorization header" to HELIUS_WEBHOOK_SECRET. */
export async function POST(req: NextRequest) {
  const secret = process.env.HELIUS_WEBHOOK_SECRET;
  const got = req.headers.get('authorization') ?? '';
  if (!secret || !safeEq(got.replace(/^Bearer\s+/i, ''), secret)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => null);
  const wallets = await query<{ address: string; label: string }>(`SELECT address, label FROM smart_wallets WHERE active`);
  const labels = new Map(wallets.map((w) => [w.address, w.label]));
  const solUsd = await getUsdPrice(SOL_MINT).catch(() => 0);
  const buys = parseHeliusBuys(body, new Set(labels.keys()), solUsd);
  let alerts = 0;
  for (const b of buys) if (await recordSmartBuy({ wallet: b.wallet, label: labels.get(b.wallet) || 'Smart wallet', mint: b.mint, usd: b.usd, sig: b.sig, at: b.at }).catch(() => false)) alerts++;
  return NextResponse.json({ received: buys.length, alerts });
}
