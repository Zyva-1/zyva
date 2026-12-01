import { route, json } from '@/lib/api/http';
import { kv } from '@/lib/redis';
import { COINS } from '@/lib/wallet/assets';

// symbol -> CoinGecko id. One cached lookup gives a real logo for every coin the wallet lists.
const IDS: Record<string, string> = {
  BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', USDC: 'usd-coin', USDT: 'tether', BNB: 'binancecoin', XRP: 'ripple', ADA: 'cardano', DOGE: 'dogecoin',
  TRX: 'tron', AVAX: 'avalanche-2', LTC: 'litecoin', POL: 'polygon-ecosystem-token', TON: 'the-open-network', SUI: 'sui', APT: 'aptos', LINK: 'chainlink',
  DAI: 'dai', SHIB: 'shiba-inu', JUP: 'jupiter-exchange-solana', BONK: 'bonk', WIF: 'dogwifcoin', JTO: 'jito-governance-token', RAY: 'raydium', PYTH: 'pyth-network',
  POPCAT: 'popcat', ARB: 'arbitrum', OP: 'optimism', PNUT: 'peanut-the-squirrel', WBTC: 'wrapped-bitcoin', WETH: 'weth',
};
const KEY = 'coin-logos:v3';

export const GET = route({ auth: false, ratePerSec: 5, name: 'coin-logos' }, async () => {
  const hit = await kv().get(KEY).catch(() => null);
  if (hit) return json({ logos: JSON.parse(hit) });
  const want = [...new Set([...COINS.map((c) => c.symbol), ...Object.keys(IDS)])].filter((s) => IDS[s]);
  try {
    const r = await fetch(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=100&ids=${want.map((s) => IDS[s]).join(',')}`, { signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error(String(r.status));
    const rows: any[] = await r.json();
    const byId = new Map(rows.map((x) => [x.id, x.image as string]));
    const logos: Record<string, string> = {};
    for (const s of want) { const u = byId.get(IDS[s]); if (u) logos[s] = u; }
    if (Object.keys(logos).length) await kv().set(KEY, JSON.stringify(logos), 86_400).catch(() => undefined);
    return json({ logos });
  } catch { return json({ logos: {} }); }
});
