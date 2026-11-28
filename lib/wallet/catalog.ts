import { kv } from '@/lib/redis';
import { CHAINS } from '@/lib/wallet/assets';

/** Searchable catalog of every major coin (like an exchange's deposit list), from CoinGecko, cached. Only networks Zyva has a wallet for are offered. */
const BASE = 'https://api.coingecko.com/api/v3';
const hdr = (): Record<string, string> => ({ accept: 'application/json', ...(process.env.COINGECKO_API_KEY ? { 'x-cg-demo-api-key': process.env.COINGECKO_API_KEY } : {}) });

export interface CatalogCoin { id: string; symbol: string; name: string; logo: string | null; rank: number | null }

async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = await kv().get(key).catch(() => null);
  if (hit) { try { return JSON.parse(hit) as T; } catch { /* reload */ } }
  const v = await load();
  await kv().set(key, JSON.stringify(v), ttl).catch(() => undefined);
  return v;
}
async function cg(path: string): Promise<any> {
  const r = await fetch(`${BASE}${path}`, { headers: hdr(), signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error(`coingecko ${r.status}`);
  return r.json();
}

/** Empty query: the top coins by market cap. Otherwise a name / ticker search. */
export async function searchCatalog(q: string): Promise<CatalogCoin[]> {
  const term = q.trim().toLowerCase().slice(0, 40);
  if (!term) {
    return cached('catalog:top', 3600, async () => (await cg('/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=100&page=1')).map((x: any) => ({ id: x.id, symbol: String(x.symbol).toUpperCase(), name: x.name, logo: x.image ?? null, rank: x.market_cap_rank ?? null })));
  }
  return cached(`catalog:q:${term}`, 600, async () => ((await cg(`/search?query=${encodeURIComponent(term)}`)).coins ?? []).slice(0, 15).map((x: any) => ({
    id: x.id, symbol: String(x.symbol).toUpperCase(), name: x.name, logo: x.large ?? x.thumb ?? null, rank: x.market_cap_rank ?? null })));
}

// CoinGecko platform key -> our chain id
const PLATFORM: Record<string, string> = {
  ethereum: 'ethereum', base: 'base', 'arbitrum-one': 'arbitrum', 'optimistic-ethereum': 'optimism', 'polygon-pos': 'polygon',
  'binance-smart-chain': 'bsc', avalanche: 'avalanche', solana: 'solana', tron: 'tron', 'the-open-network': 'ton', sui: 'sui', aptos: 'aptos',
};
// coins whose own network is not an ERC-20 style platform
const NATIVE: Record<string, string> = { bitcoin: 'bitcoin', ripple: 'xrp', cardano: 'cardano', dogecoin: 'dogecoin', litecoin: 'litecoin', solana: 'solana', ethereum: 'ethereum',
  binancecoin: 'bsc', tron: 'tron', 'avalanche-2': 'avalanche', 'the-open-network': 'ton', sui: 'sui', aptos: 'aptos', 'polygon-ecosystem-token': 'polygon' };

export interface CoinNetworks { id: string; symbol: string; name: string; logo: string | null; networks: { chain: string; contract: string | null }[] }

export async function coinNetworks(id: string): Promise<CoinNetworks | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(id)) return null;
  return cached<CoinNetworks | null>(`catalog:net:${id}`, 86_400, async () => {
    const d = await cg(`/coins/${id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false&sparkline=false`);
    const nets = new Map<string, string | null>();
    if (NATIVE[id] && NATIVE[id] in CHAINS) nets.set(NATIVE[id], null);
    for (const [k, addr] of Object.entries<string>(d.platforms ?? {})) { const c = PLATFORM[k]; if (c && c in CHAINS && !nets.has(c)) nets.set(c, addr || null); }
    return { id, symbol: String(d.symbol).toUpperCase(), name: d.name, logo: d.image?.large ?? null, networks: [...nets].map(([chain, contract]) => ({ chain, contract })) };
  });
}
