import { memo, peek } from '@/lib/mcache';
import { env } from '@/lib/env';
import { kv } from '@/lib/redis';
import { ZyvaError } from '@/types';
import { decodeEntities } from '@/lib/text';

export type Timeframe = '1m' | '5m' | '15m' | '1h' | '4h' | '1d';
const TF: Record<Timeframe, { unit: 'minute' | 'hour' | 'day'; agg: number }> = {
  '1m': { unit: 'minute', agg: 1 }, '5m': { unit: 'minute', agg: 5 }, '15m': { unit: 'minute', agg: 15 },
  '1h': { unit: 'hour', agg: 1 }, '4h': { unit: 'hour', agg: 4 }, '1d': { unit: 'day', agg: 1 },
};
export const isTimeframe = (s: string): s is Timeframe => s in TF;

export interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }

/**
 * GeckoTerminal's free tier allows ~30 calls/minute. Background chart previews (sparklines) go through a gate that spaces
 * calls out, so a page with a dozen previews can't use up the allowance and starve the main chart. The main chart skips the gate.
 */
let gate: Promise<void> = Promise.resolve();
function gated<T>(fn: () => Promise<T>): Promise<T> {
  const run = gate.then(fn, fn);
  gate = run.then(() => new Promise<void>((r) => setTimeout(r, 2200)), () => new Promise<void>((r) => setTimeout(r, 2200)));
  return run;
}
const inflight = new Map<string, Promise<any>>();
const FRESH_S: Record<Timeframe, number> = { '1m': 15, '5m': 45, '15m': 90, '1h': 600, '4h': 1800, '1d': 3600 };

/** OHLCV for a pool. `mint` makes the series that token's USD price, whichever side of the pool it sits on (SOL/USDC would otherwise chart USDC as SOL).
 *  If GeckoTerminal is rate-limiting or down, the last good copy (kept for a day) is served instead of an error. */
export function getCandles(pool: string, tf: Timeframe, limit = 300, mint?: string, opts: { background?: boolean } = {}): Promise<Candle[]> {
  return memo(`gt-mem:${pool}:${tf}:${mint ?? ''}:${limit}`, Math.min(FRESH_S[tf], 20) * 1000, () => getCandlesRaw(pool, tf, limit, mint, opts), 300_000);
}
/**
 * Small chart previews (the lines in the market list). They never make anyone wait: if we already have the line, return it at once;
 * if not, start fetching it quietly and return null so the page can ask again in a few seconds. A page with 20 previews used to hold the
 * browser's few connections open for a minute, which left the main chart and trade panel blank.
 */
export function getSparkCandles(pool: string, tf: Timeframe, mint: string): Candle[] | null {
  const key = `gt-mem:${pool}:${tf}:${mint}:300`;
  const have = peek<Candle[]>(key);
  void getCandles(pool, tf, 300, mint, { background: true }).catch(() => undefined);   // refreshes if old, fetches if missing
  return have ?? null;
}
async function getCandlesRaw(pool: string, tf: Timeframe, limit: number, mint: string | undefined, opts: { background?: boolean }): Promise<Candle[]> {
  const cfg = TF[tf];
  const key = `gt:ohlcv:${pool}:${tf}:${mint ?? 'base'}`;
  const hit = await kv().get(key).catch(() => null);
  if (hit) return JSON.parse(hit);
  const url = `${env.geckoUrl}/networks/solana/pools/${pool}/ohlcv/${cfg.unit}?aggregate=${cfg.agg}&limit=${limit}${mint ? `&currency=usd&token=${mint}` : ''}`;
  // Free tier rate-limits (429) and has brief hiccups: retry a couple of times instead of showing a broken chart.
  const fetchIt = async () => {
    let last = 0;
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(url, { headers: { Accept: 'application/json;version=20230302' }, signal: AbortSignal.timeout(6000) });
        if (res.ok) return (await res.json()) as any;
        last = res.status;
        if (res.status !== 429 && res.status < 500) break;
      } catch { last = 0; }
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
    throw new ZyvaError('MARKET_DATA_UNAVAILABLE', `Chart data unavailable (${last || 'timeout'})`, 503);
  };
  // Same chart asked for twice at once (two tabs, refetches) shares one upstream call.
  const flightKey = key;
  let j: any;
  try { j = await (inflight.get(flightKey) ?? (() => { const p = (opts.background ? gated(fetchIt) : fetchIt()).finally(() => inflight.delete(flightKey)); inflight.set(flightKey, p); return p; })()); }
  catch (e) {
    const stale = await kv().get(`${key}:stale`).catch(() => null);
    if (stale) return JSON.parse(stale);
    throw e;
  }
  const list: number[][] = j?.data?.attributes?.ohlcv_list ?? [];
  const candles = list
    .map(([t, o, h, l, c, v]) => ({ time: t, open: o, high: h, low: l, close: c, volume: v }))
    .sort((a, b) => a.time - b.time);
  const body = JSON.stringify(candles);
  await kv().set(key, body, candles.length ? FRESH_S[tf] : 5).catch(() => undefined);
  if (candles.length) await kv().set(`${key}:stale`, body, 86_400).catch(() => undefined);
  return candles;
}

export interface TrendingRow {
  mint: string; symbol: string; name: string; priceUsd: number; volume24h: number;
  change24h: number | null; change1h: number | null; liquidityUsd: number; pool: string; imageUrl?: string | null;
}

/** Several visitors asking at the same moment share one request to the provider (its free plan allows only a few per minute). */
const trendingInFlight = new Map<string, Promise<TrendingRow[]>>();

export async function getTrending(window: '5m' | '1h' | '6h' | '24h' = '1h'): Promise<TrendingRow[]> {
  const key = `trend:solana:${window}`;
  const hit = await kv().get(key);
  if (hit) return JSON.parse(hit);
  const running = trendingInFlight.get(key);
  if (running) return running;
  const p = fetchTrending(window, key).finally(() => trendingInFlight.delete(key));
  trendingInFlight.set(key, p);
  return p;
}

/** Fresh list for 30s. A copy is also kept for an hour: if the provider is slow, busy or down, people see the last good list instead of an error. */
async function fetchTrending(window: '5m' | '1h' | '6h' | '24h', key: string): Promise<TrendingRow[]> {
  const stale = async () => { const s = await kv().get(`${key}:last`).catch(() => null); return s ? (JSON.parse(s) as TrendingRow[]) : null; };
  let res: Response;
  const url = `${env.geckoUrl}/networks/solana/trending_pools?duration=${window}&include=base_token`;
  try { res = await fetch(url, { headers: { Accept: 'application/json;version=20230302' }, signal: AbortSignal.timeout(6000) }); }
  catch (e) { const old = await stale(); if (old) return old; throw e; }
  if (!res.ok) {
    const old = await stale(); if (old) return old;
    throw new ZyvaError('MARKET_DATA_UNAVAILABLE', 'Trending is busy right now. Try again in a moment.', 503);
  }
  const j = (await res.json()) as any;
  const tokens = new Map<string, any>((j.included ?? []).map((i: any) => [i.id, i.attributes]));
  const rows: TrendingRow[] = (j.data ?? []).map((p: any) => {
    const a = p.attributes;
    const t = tokens.get(p.relationships?.base_token?.data?.id) ?? {};
    const mint = t.address ?? String(p.relationships?.base_token?.data?.id ?? '').replace('solana_', '');
    return {
      mint,
      symbol: decodeEntities(t.symbol ?? String(a.name).split(' / ')[0]),
      name: decodeEntities(t.name ?? a.name),
      imageUrl: t.image_url && !/missing|placeholder/i.test(String(t.image_url)) ? String(t.image_url) : null,
      priceUsd: Number(a.base_token_price_usd),
      volume24h: Number(a.volume_usd?.h24 ?? 0),
      change24h: a.price_change_percentage?.h24 != null ? Number(a.price_change_percentage.h24) : null,
      change1h: a.price_change_percentage?.h1 != null ? Number(a.price_change_percentage.h1) : null,
      liquidityUsd: Number(a.reserve_in_usd ?? 0),
      pool: a.address,
    };
  }).filter((r: TrendingRow) => r.mint);
  await kv().set(key, JSON.stringify(rows), 30);
  await kv().set(`${key}:last`, JSON.stringify(rows), 3600).catch(() => undefined);
  return rows;
}

export interface PoolTrade { id: string; time: string; side: 'buy' | 'sell'; usd: number; tokenAmount: number; priceUsd: number; trader: string; tx: string }

/** Latest swaps in a pool (GeckoTerminal returns the last ~300). `mint` decides which side counts as buy vs sell. */
export async function getPoolTrades(pool: string, mint: string, limit = 40): Promise<PoolTrade[]> {
  const key = `gt:trades:${pool}`;
  let list: any[];
  const hit = await kv().get(key).catch(() => null);
  if (hit) list = JSON.parse(hit);
  else {
    const res = await fetch(`${env.geckoUrl}/networks/solana/pools/${pool}/trades`, { headers: { Accept: 'application/json;version=20230302' }, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new ZyvaError('MARKET_DATA_UNAVAILABLE', 'Trades unavailable', 503);
    list = ((await res.json()) as any)?.data ?? [];
    await kv().set(key, JSON.stringify(list), 8).catch(() => undefined);
  }
  return list.slice(0, limit).map((t: any) => {
    const a = t.attributes ?? {};
    // kind is relative to the pool's base token; if our token is the quote side the direction flips
    const tokenIsTo = a.to_token_address === mint;
    const side: 'buy' | 'sell' = tokenIsTo ? 'buy' : 'sell';
    const amount = Number(tokenIsTo ? a.to_token_amount : a.from_token_amount);
    return {
      id: String(t.id), time: a.block_timestamp, side, usd: Number(a.volume_in_usd ?? 0), tokenAmount: amount,
      priceUsd: Number(tokenIsTo ? a.price_to_in_usd : a.price_from_in_usd), trader: a.tx_from_address ?? '', tx: a.tx_hash ?? '',
    };
  }).filter((t) => t.time && t.tx);
}
