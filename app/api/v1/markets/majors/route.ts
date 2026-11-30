import { route, json } from '@/lib/api/http';
import { getTokenPairs } from '@/lib/market-data/dexscreener';
import { jupiterIcons } from '@/lib/market-data/jupiter-tokens';
import { kv } from '@/lib/redis';

/**
 * Major crypto that can really be traded on Solana. Bitcoin and Ethereum are NOT on Solana (only wrapped copies are), so they are never offered as
 * tradable tokens: they come back separately as `reference` (price and 24h change only) and real BTC/ETH are swapped through Cross-chain.
 */
const MAJORS: { mint: string; label: string; name: string; wrapped?: boolean }[] = [
  { mint: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', label: 'BTC', name: 'Bitcoin', wrapped: true },
  { mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', label: 'ETH', name: 'Ethereum', wrapped: true },
  { mint: 'So11111111111111111111111111111111111111112', label: 'SOL', name: 'Solana' },
  { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', label: 'USDC', name: 'USD Coin' },
  { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', label: 'USDT', name: 'Tether' },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', label: 'JUP', name: 'Jupiter' },
  { mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', label: 'JTO', name: 'Jito' },
  { mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', label: 'RAY', name: 'Raydium' },
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', label: 'BONK', name: 'Bonk' },
  { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', label: 'WIF', name: 'dogwifhat' },
  { mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', label: 'PYTH', name: 'Pyth Network' },
  { mint: 'orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE', label: 'ORCA', name: 'Orca' },
  { mint: 'jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v', label: 'JUPSOL', name: 'Jupiter Staked SOL' },
  { mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', label: 'JITOSOL', name: 'Jito Staked SOL' },
  { mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', label: 'MSOL', name: 'Marinade Staked SOL' },
  { mint: 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1', label: 'BSOL', name: 'BlazeStake SOL' },
  { mint: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', label: 'PYUSD', name: 'PayPal USD' },
  { mint: '85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ', label: 'W', name: 'Wormhole' },
  { mint: 'rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof', label: 'RENDER', name: 'Render' },
  { mint: 'hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux', label: 'HNT', name: 'Helium' },
  { mint: 'DriFtupJYLTosbwoN8koMbEYSx54aFAVLddWsbksjwg7', label: 'DRIFT', name: 'Drift' },
  { mint: 'KMNo3nJsBXfcpJTVhZcXLW7RmTwTt4GVFE7suUBo9sS', label: 'KMNO', name: 'Kamino' },
  { mint: 'TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6', label: 'TNSR', name: 'Tensor' },
  { mint: 'mb1eu7TzEc71KxDpsmsKoucSSuuoGLv1drys1oP2jh6', label: 'MOBILE', name: 'Helium Mobile' },
  { mint: 'iotEVVZLEywoTn1QdwNPddxPWszn3zFhEot3MfL9fns', label: 'IOT', name: 'Helium IOT' },
  { mint: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr', label: 'POPCAT', name: 'Popcat' },
  { mint: '2zMMhcVQEXDtdE6vsFS7S7D5oUodfJHE8vd1gnBouauv', label: 'PENGU', name: 'Pudgy Penguins' },
  { mint: '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN', label: 'TRUMP', name: 'Official Trump' },
  { mint: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump', label: 'FARTCOIN', name: 'Fartcoin' },
  { mint: 'CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump', label: 'GOAT', name: 'Goatseus Maximus' },
  { mint: 'ED5nyyWEzpPPiWimP8vYm7sD7TD3LAt3Q3gRTWHzPJBY', label: 'MOODENG', name: 'Moo Deng' },
  { mint: '63LfDmNb3MQ8mw9MtZ2To9bEA2M71kZUUGq5tiJxcqj9', label: 'GIGA', name: 'Gigachad' },
  { mint: 'HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC', label: 'AI16Z', name: 'ai16z' },
];

export const GET = route({ auth: false }, async () => {
  // Same list for everyone and prices move slowly enough: serve a 15-second copy so the dashboard opens instantly. If the data source is down, the last good copy (1 hour) is used.
  const hit = await kv().get('majors:v2').catch(() => null);
  if (hit) return json(JSON.parse(hit));
  try { return json(await build()); }
  catch (e) { const stale = await kv().get('majors:v2:stale').catch(() => null); if (stale) return json(JSON.parse(stale)); throw e; }
});

async function build() {
  const pairs = await getTokenPairs(MAJORS.map((m) => m.mint)); // one request for all of them
  const missing = MAJORS.filter((m) => !pairs.get(m.mint)?.imageUrl).map((m) => m.mint);
  const icons = await jupiterIcons(missing);
  const all = MAJORS.flatMap((m) => {
    const p = pairs.get(m.mint);
    return p ? [{ mint: m.mint, symbol: m.label, name: m.name, wrapped: !!m.wrapped, priceUsd: p.priceUsd, change24h: p.change.h24, volume24h: p.volume24h, liquidityUsd: p.liquidityUsd, marketCap: p.marketCap ?? p.fdv, imageUrl: p.imageUrl ?? icons.get(m.mint) ?? `https://dd.dexscreener.com/ds-data/tokens/solana/${m.mint}.png` }] : [];
  });
  const tokens = all.filter((t) => !t.wrapped);
  const reference = all.filter((t) => t.wrapped).map((t) => ({ symbol: t.symbol, name: t.name, priceUsd: t.priceUsd, change24h: t.change24h, volume24h: t.volume24h, marketCap: t.marketCap, imageUrl: t.imageUrl, mint: t.mint }));
  const out = { tokens, reference };
  const body = JSON.stringify(out);
  await kv().set('majors:v2', body, 15).catch(() => undefined);
  if (tokens.length) await kv().set('majors:v2:stale', body, 3600).catch(() => undefined);
  return out;
}
