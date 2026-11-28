import { memo } from '@/lib/mcache';
import { env } from '@/lib/env';
import { kv } from '@/lib/redis';
import type { PairInfo } from './dexscreener';

/**
 * Fallback token lookup. Jupiter indexes new launches (pump.fun etc.) before DexScreener does,
 * so a freshly launched coin can still be found by its mint. Never throws: failure just means "no extra results".
 * NOTE: response shape follows Jupiter Tokens API v2 and has not been exercised against the live API yet.
 */
export function jupiterSearch(query: string): Promise<PairInfo[]> {
  return memo(`jt-mem:${query.toLowerCase()}`, 15_000, () => jupiterSearchRaw(query), 300_000);
}
async function jupiterSearchRaw(query: string): Promise<PairInfo[]> {
  const key = `jt:${query.toLowerCase()}`;
  try {
    let raw = await kv().get(key);
    if (!raw) {
      const res = await fetch(`${env.jupiterTokensUrl}/search?query=${encodeURIComponent(query)}`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return [];
      raw = JSON.stringify(await res.json());
      await kv().set(key, raw, 15);
    }
    const arr = JSON.parse(raw) as any[];
    return (Array.isArray(arr) ? arr : []).slice(0, 10).flatMap((t) => {
      const price = Number(t.usdPrice);
      if (!t.id || !t.symbol || !Number.isFinite(price)) return [];
      return [{
        mint: t.id, symbol: t.symbol, name: t.name ?? t.symbol, priceUsd: price,
        marketCap: t.mcap ?? null, fdv: t.fdv ?? null, liquidityUsd: Number(t.liquidity) || 0,
        volume24h: (t.stats24h?.buyVolume ?? 0) + (t.stats24h?.sellVolume ?? 0),
        change: { m5: t.stats5m?.priceChange ?? null, h1: t.stats1h?.priceChange ?? null, h6: t.stats6h?.priceChange ?? null, h24: t.stats24h?.priceChange ?? null },
        pairAddress: '', dex: 'jupiter', imageUrl: t.icon ?? null, pairCreatedAt: null,
        verified: t.isVerified === true || (Array.isArray(t.tags) && t.tags.includes('verified')),
      } satisfies PairInfo];
    });
  } catch { return []; }
}

/** Logos for many mints at once (Jupiter accepts a comma-separated list). Cached for an hour; failure just means no icons. */
export async function jupiterIcons(mints: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!mints.length) return out;
  const key = `jt:icons:${mints.length}:${mints.slice(0, 3).join(',')}`;
  try {
    let raw = await kv().get(key);
    if (!raw) {
      const res = await fetch(`${env.jupiterTokensUrl}/search?query=${encodeURIComponent(mints.slice(0, 100).join(','))}`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) return out;
      raw = JSON.stringify(await res.json());
      await kv().set(key, raw, 3600);
    }
    for (const t of JSON.parse(raw) as any[]) if (t?.id && t?.icon) out.set(t.id, t.icon);
  } catch { /* no icons is fine */ }
  return out;
}
