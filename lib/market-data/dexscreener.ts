import { memo } from '@/lib/mcache';
import { env } from '@/lib/env';
import { kv } from '@/lib/redis';
import { USDC_MINT, WSOL_MINT } from '@/lib/solana/constants';
import { ZyvaError } from '@/types';
import { decodeEntities } from '@/lib/text';

export interface PairInfo {
  mint: string;
  symbol: string;
  name: string;
  priceUsd: number;
  marketCap: number | null;
  fdv: number | null;
  liquidityUsd: number;
  volume24h: number;
  change: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  pairAddress: string;
  dex: string;
  imageUrl: string | null;
  pairCreatedAt: number | null;
  priceNative?: number | null;
  verified?: boolean;
  txns?: { m5: TxnCount; h1: TxnCount; h6: TxnCount; h24: TxnCount };
  volume?: { m5: number; h1: number; h6: number; h24: number };
  links?: { websites: string[]; twitter: string | null; telegram: string | null };
}
export interface TxnCount { buys: number; sells: number }

function ds<T>(path: string, ttl: number, timeoutMs = 5000): Promise<T> {
  return memo(`ds:${path}`, Math.min(ttl, 30) * 1000, () => dsFetch<T>(path, ttl, timeoutMs), 90_000);
}
async function dsFetch<T>(path: string, ttl: number, timeoutMs: number): Promise<T> {
  const key = `ds:${path}`;
  // a slow or broken Redis must never take market data down with it: treat cache errors as a miss
  const hit = await kv().get(key).catch(() => null);
  if (hit) return JSON.parse(hit) as T;
  const res = await fetch(`${env.dexscreenerUrl}${path}`, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new ZyvaError('MARKET_DATA_UNAVAILABLE', 'Market data unavailable', 503);
  const data = (await res.json()) as T;
  await kv().set(key, JSON.stringify(data), ttl).catch(() => undefined);
  return data;
}

const tx = (t: any): TxnCount => ({ buys: Number(t?.buys ?? 0), sells: Number(t?.sells ?? 0) });

function toPair(p: any, mintHint?: string): PairInfo | null {
  if (!p || p.chainId !== 'solana') return null;
  const base = p.baseToken, quote = p.quoteToken;
  // normalise so `mint` is the non-quote side
  const isBase = !mintHint || base?.address === mintHint;
  const tok = isBase ? base : quote;
  if (!tok?.address) return null;
  const priceUsd = isBase ? Number(p.priceUsd) : null;
  if (priceUsd === null || !Number.isFinite(priceUsd)) return null;
  return {
    mint: tok.address,
    symbol: decodeEntities(tok.symbol),
    name: tok.address === WSOL_MINT ? 'Solana' : decodeEntities(tok.name),
    priceUsd,
    marketCap: p.marketCap ?? null,
    fdv: p.fdv ?? null,
    liquidityUsd: p.liquidity?.usd ?? 0,
    volume24h: p.volume?.h24 ?? 0,
    change: {
      m5: p.priceChange?.m5 ?? null, h1: p.priceChange?.h1 ?? null,
      h6: p.priceChange?.h6 ?? null, h24: p.priceChange?.h24 ?? null,
    },
    pairAddress: p.pairAddress,
    dex: p.dexId,
    imageUrl: p.info?.imageUrl ?? null,
    pairCreatedAt: p.pairCreatedAt ?? null,
    priceNative: isBase && Number.isFinite(Number(p.priceNative)) ? Number(p.priceNative) : null,
    txns: {
      m5: tx(p.txns?.m5), h1: tx(p.txns?.h1), h6: tx(p.txns?.h6), h24: tx(p.txns?.h24),
    },
    volume: { m5: p.volume?.m5 ?? 0, h1: p.volume?.h1 ?? 0, h6: p.volume?.h6 ?? 0, h24: p.volume?.h24 ?? 0 },
    links: {
      websites: ((p.info?.websites ?? []) as any[]).map((w) => w.url).filter(Boolean),
      twitter: ((p.info?.socials ?? []) as any[]).find((x) => x.type === 'twitter')?.url ?? null,
      telegram: ((p.info?.socials ?? []) as any[]).find((x) => x.type === 'telegram')?.url ?? null,
    },
  };
}

/** Highest-liquidity pair for a mint. */
export async function getTokenPair(mint: string, opts: { fallback?: boolean; timeoutMs?: number } = {}): Promise<PairInfo | null> {
  const pairs = await ds<any[]>(`/tokens/v1/solana/${mint}`, 2, opts.timeoutMs);
  const best = (pairs ?? [])
    .filter((p) => p.baseToken?.address === mint)
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  if (best) return toPair(best, mint);
  if (opts.fallback === false) return null;
  // brand-new launches may not be on DexScreener yet: fall back to Jupiter's index
  const { jupiterSearch } = await import('./jupiter-tokens');
  return (await jupiterSearch(mint)).find((x) => x.mint === mint) ?? null;
}

/** Many mints in ONE request (DexScreener allows 30 per call). Best-liquidity pair per mint. Missing mints are just absent from the map. */
export async function getTokenPairs(mints: string[]): Promise<Map<string, PairInfo>> {
  const out = new Map<string, PairInfo>();
  const want = new Set(mints);
  const chunks: string[][] = [];
  for (let i = 0; i < mints.length; i += 30) chunks.push(mints.slice(i, i + 30));
  const results = await Promise.allSettled(chunks.map((c) => ds<any[]>(`/tokens/v1/solana/${c.join(',')}`, 10)));
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const p of r.value ?? []) {
      const m = p?.baseToken?.address;
      if (!m || !want.has(m)) continue;
      const info = toPair(p, m);
      if (info && info.liquidityUsd >= (out.get(m)?.liquidityUsd ?? -1)) out.set(m, info);
    }
  }
  return out;
}

export async function searchTokens(q: string): Promise<PairInfo[]> {
  const r = await ds<{ pairs?: any[] }>(`/latest/dex/search?q=${encodeURIComponent(q)}`, 10);
  const seen = new Set<string>();
  const out: PairInfo[] = [];
  for (const p of (r.pairs ?? []).filter((x) => x.chainId === 'solana')) {
    const info = toPair(p, p.baseToken?.address);
    if (!info || seen.has(info.mint)) continue;
    seen.add(info.mint);
    out.push(info);
  }
  return out.sort((a, b) => b.liquidityUsd - a.liquidityUsd).slice(0, 20);
}

/** USD price of a mint (Redis cached ~2s). SOL and stables get fast paths. */
export async function getUsdPrice(mint: string): Promise<number> {
  if (mint === USDC_MINT) return 1;
  return memo(`price:solana:${mint}`, 2000, async () => {
    const key = `price:solana:${mint}`;
    const hit = await kv().get(key).catch(() => null);
    if (hit) return Number(hit);
    const pair = await getTokenPair(mint);
    if (!pair) throw new ZyvaError('PRICE_UNAVAILABLE', 'Price unavailable for this token', 503);
    await kv().set(key, String(pair.priceUsd), 2).catch(() => undefined);
    return pair.priceUsd;
  });
}

export const getSolUsd = () => getUsdPrice(WSOL_MINT);

// ---------------------------------------------------------------------------------------------------------------------
// Ethereum-style networks (Base, Ethereum, BNB Chain). Same data source, different chain.
// ---------------------------------------------------------------------------------------------------------------------
export const EVM_TRADE_CHAINS = ['base', 'ethereum', 'bsc'] as const;
export type EvmTradeChain = (typeof EVM_TRADE_CHAINS)[number];
export const isEvmTradeChain = (c: string): c is EvmTradeChain => (EVM_TRADE_CHAINS as readonly string[]).includes(c);
/** Our chain name -> DexScreener's chain id (they differ only for BNB Chain). */
const DS_CHAIN: Record<EvmTradeChain, string> = { base: 'base', ethereum: 'ethereum', bsc: 'bsc' };
export const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export interface EvmPairInfo extends PairInfo { chain: EvmTradeChain }

function toEvmPair(p: any, chain: EvmTradeChain, address?: string): EvmPairInfo | null {
  if (!p || p.chainId !== DS_CHAIN[chain]) return null;
  const want = address?.toLowerCase();
  const isBase = !want || String(p.baseToken?.address).toLowerCase() === want;
  if (!isBase) return null;   // we only list the coin side of a pair, never the paired coin
  const tok = p.baseToken;
  const priceUsd = Number(p.priceUsd);
  if (!tok?.address || !Number.isFinite(priceUsd) || priceUsd <= 0) return null;
  const base = toPair({ ...p, chainId: 'solana' }, tok.address);
  if (!base) return null;
  // Many coins have no picture in DexScreener's pair data; their own icon server often still has one.
  const imageUrl = base.imageUrl ?? `https://dd.dexscreener.com/ds-data/tokens/${DS_CHAIN[chain]}/${String(tok.address).toLowerCase()}.png`;
  return { ...base, imageUrl, mint: tok.address, chain };
}

/** Highest-liquidity pair for one coin on one network. */
export async function getEvmPair(chain: EvmTradeChain, address: string, timeoutMs?: number): Promise<EvmPairInfo | null> {
  if (!EVM_ADDRESS.test(address)) return null;
  const pairs = await ds<any[]>(`/tokens/v1/${DS_CHAIN[chain]}/${address}`, 3, timeoutMs);
  const best = (pairs ?? [])
    .filter((p) => String(p.baseToken?.address).toLowerCase() === address.toLowerCase())
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  return best ? toEvmPair(best, chain, address) : null;
}

/** Many coins on one network in one request (DexScreener allows 30). */
export async function getEvmPairs(chain: EvmTradeChain, addresses: string[]): Promise<Map<string, EvmPairInfo>> {
  const out = new Map<string, EvmPairInfo>();
  const list = [...new Set(addresses.filter((a) => EVM_ADDRESS.test(a)))];
  for (let i = 0; i < list.length; i += 30) {
    const chunk = list.slice(i, i + 30);
    const rows = await ds<any[]>(`/tokens/v1/${DS_CHAIN[chain]}/${chunk.join(',')}`, 5, 8000).catch(() => []);
    for (const p of rows ?? []) {
      const a = String(p?.baseToken?.address ?? '').toLowerCase();
      if (!a || !chunk.some((c) => c.toLowerCase() === a)) continue;
      const info = toEvmPair(p, chain, p.baseToken.address);
      if (info && info.liquidityUsd >= (out.get(a)?.liquidityUsd ?? -1)) out.set(a, info);
    }
  }
  return out;
}

/** Search by name, symbol or contract across the networks that are switched on. */
export async function searchEvmTokens(q: string, chains: EvmTradeChain[]): Promise<EvmPairInfo[]> {
  if (!chains.length) return [];
  const r = await ds<{ pairs?: any[] }>(`/latest/dex/search?q=${encodeURIComponent(q)}`, 10);
  const seen = new Set<string>();
  const out: EvmPairInfo[] = [];
  for (const p of (r.pairs ?? [])) {
    const chain = chains.find((c) => DS_CHAIN[c] === p.chainId);
    if (!chain) continue;
    const info = toEvmPair(p, chain, p.baseToken?.address);
    const key = info ? `${chain}:${info.mint.toLowerCase()}` : '';
    if (!info || seen.has(key)) continue;
    seen.add(key);
    out.push(info);
  }
  return out.sort((a, b) => b.liquidityUsd - a.liquidityUsd);
}
