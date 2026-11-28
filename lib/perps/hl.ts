import { env } from '@/lib/env';
import { memo } from '@/lib/mcache';
import { ZyvaError } from '@/types';
import type { Sig } from './wire';

/** Thin Hyperliquid REST client. Info calls are free reads; exchange calls are signed actions. */
async function post<T>(path: '/info' | '/exchange', body: unknown, timeoutMs = 8000): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${env.hlUrl}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  } catch { throw new ZyvaError('PERPS_UNAVAILABLE', 'Could not reach the perps exchange. Try again in a moment.', 503); }
  const text = await r.text();
  if (!r.ok) throw new ZyvaError('PERPS_UNAVAILABLE', r.status === 429 ? 'The perps exchange is busy. Try again in a moment.' : `Perps exchange error (${r.status})`, 503);
  try { return JSON.parse(text) as T; } catch { throw new ZyvaError('PERPS_UNAVAILABLE', 'Unexpected reply from the perps exchange', 502); }
}
export const info = <T>(body: unknown) => post<T>('/info', body);

export interface PerpMarket {
  coin: string; asset: number; szDecimals: number; maxLeverage: number; onlyIsolated: boolean;
  markPx: number; midPx: number; prevDayPx: number; change24h: number; fundingHourly: number; openInterestUsd: number; dayVolumeUsd: number;
}
type Meta = { universe: { name: string; szDecimals: number; maxLeverage: number; onlyIsolated?: boolean; isDelisted?: boolean }[] };
type Ctx = { dayNtlVlm: string; funding: string; markPx: string; midPx: string | null; openInterest: string; oraclePx: string; prevDayPx: string };

/** Every tradable market with its live numbers. Cached for a few seconds: it is one call for all of them. */
export function markets(): Promise<PerpMarket[]> {
  return memo('hl:markets', 4_000, async () => {
    const [meta, ctxs] = await info<[Meta, Ctx[]]>({ type: 'metaAndAssetCtxs' });
    const out: PerpMarket[] = [];
    meta.universe.forEach((u, i) => {
      const c = ctxs[i]; if (!c || u.isDelisted) return;
      const mark = Number(c.markPx), prev = Number(c.prevDayPx);
      out.push({
        coin: u.name, asset: i, szDecimals: u.szDecimals, maxLeverage: u.maxLeverage, onlyIsolated: Boolean(u.onlyIsolated),
        markPx: mark, midPx: Number(c.midPx ?? c.markPx), prevDayPx: prev, change24h: prev > 0 ? (mark - prev) / prev : 0,
        fundingHourly: Number(c.funding), openInterestUsd: Number(c.openInterest) * Number(c.oraclePx), dayVolumeUsd: Number(c.dayNtlVlm),
      });
    });
    return out.sort((a, b) => b.dayVolumeUsd - a.dayVolumeUsd);
  });
}
export async function market(coin: string): Promise<PerpMarket> {
  const m = (await markets()).find((x) => x.coin.toUpperCase() === coin.toUpperCase());
  if (!m) throw new ZyvaError('UNKNOWN_MARKET', `${coin} is not available for perps`, 404);
  return m;
}
export const mids = () => memo('hl:mids', 1_500, () => info<Record<string, string>>({ type: 'allMids' }));

export interface RawPosition {
  coin: string; szi: string; entryPx: string; positionValue: string; unrealizedPnl: string; returnOnEquity: string; liquidationPx: string | null; marginUsed: string;
  leverage: { type: 'cross' | 'isolated'; value: number }; cumFunding: { sinceOpen: string };
}
export interface Clearinghouse { assetPositions: { position: RawPosition }[]; marginSummary: { accountValue: string; totalMarginUsed: string; totalNtlPos: string }; withdrawable: string }
export const clearinghouse = (user: string) => info<Clearinghouse>({ type: 'clearinghouseState', user });
export interface RawOpenOrder { coin: string; limitPx: string; oid: number; side: 'A' | 'B'; sz: string; timestamp: number }
export const openOrders = (user: string) => info<RawOpenOrder[]>({ type: 'openOrders', user });
export const userFills = (user: string) => info<{ coin: string; px: string; sz: string; side: 'A' | 'B'; time: number; closedPnl: string; fee: string; dir: string; hash: string; builderFee?: string }[]>({ type: 'userFills', user });
export const maxBuilderFee = (user: string, builder: string) => info<number>({ type: 'maxBuilderFee', user, builder });

const IV_MS: Record<string, number> = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3, '4h': 14400e3, '1d': 86400e3 };
export const CANDLE_TFS = Object.keys(IV_MS);
export async function candles(coin: string, tf: string, count = 300) {
  const ms = IV_MS[tf]; if (!ms) throw new ZyvaError('BAD_TIMEFRAME', 'Unsupported timeframe', 422);
  const end = Date.now();
  const rows = await memo(`hl:c:${coin}:${tf}`, tf === '1m' ? 3_000 : 8_000, () => info<{ t: number; o: string; h: string; l: string; c: string; v: string }[]>({ type: 'candleSnapshot', req: { coin, interval: tf, startTime: end - ms * count, endTime: end } }));
  return rows.map((k) => ({ time: Math.floor(k.t / 1000), open: Number(k.o), high: Number(k.h), low: Number(k.l), close: Number(k.c), volume: Number(k.v) * Number(k.c) }));
}

export type ExchangeResp = { status: 'ok'; response: any } | { status: 'err'; response: string };
export async function exchange(action: unknown, nonce: number, signature: Sig): Promise<ExchangeResp> {
  return post<ExchangeResp>('/exchange', { action, nonce, signature }, 10_000);
}
