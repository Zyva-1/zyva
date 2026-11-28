import { route, json } from '@/lib/api/http';
import { getTokenPair } from '@/lib/market-data/dexscreener';
import { getPoolTrades } from '@/lib/market-data/geckoterminal';

/** Live on-chain swap feed for this token's main pool (everyone, not just Zyva users). */
export const GET = route<{ mint: string }>({ auth: false }, async ({ params }) => {
  const pair = await getTokenPair(params.mint).catch(() => null);
  if (!pair?.pairAddress) return json({ items: [] });
  return json({ items: await getPoolTrades(pair.pairAddress, params.mint).catch(() => []) });
});
