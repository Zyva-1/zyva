import { route, json } from '@/lib/api/http';
import { getTrending } from '@/lib/market-data/geckoterminal';
import { getTokenPairs } from '@/lib/market-data/dexscreener';
import { jupiterIcons } from '@/lib/market-data/jupiter-tokens';
import { kv } from '@/lib/redis';

/** Trending tokens with logos. GeckoTerminal has no logo for many new tokens, so missing ones are filled from DexScreener, then Jupiter. */
export const GET = route({ auth: false }, async ({ req }) => {
  const w = req.nextUrl.searchParams.get('window') ?? '1h';
  const window = (['5m', '1h', '6h', '24h'].includes(w) ? w : '1h') as '5m' | '1h' | '6h' | '24h';
  const ck = `trend:img:${window}`;
  const hit = await kv().get(ck).catch(() => null);
  if (hit) return json({ window, tokens: JSON.parse(hit) });
  const tokens = await getTrending(window);
  const missing = () => tokens.filter((t) => !t.imageUrl).map((t) => t.mint);
  if (missing().length) {
    const pairs = await getTokenPairs(missing().slice(0, 30)).catch(() => new Map());
    for (const t of tokens) if (!t.imageUrl) t.imageUrl = pairs.get(t.mint)?.imageUrl ?? null;
  }
  if (missing().length) {
    const icons = await jupiterIcons(missing().slice(0, 30)).catch(() => new Map<string, string>());
    for (const t of tokens) if (!t.imageUrl) t.imageUrl = icons.get(t.mint) ?? null;
  }
  await kv().set(ck, JSON.stringify(tokens), 60).catch(() => undefined);
  return json({ window, tokens });
});
