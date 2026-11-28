import { route, json } from '@/lib/api/http';
import { env } from '@/lib/env';
import { markets } from '@/lib/perps/hl';

/** All perp markets with live numbers, busiest first. Same for every user, so it is cached for a few seconds. */
export const GET = route({ ratePerSec: 10, name: 'perps-markets' }, async () => {
  const items = (await markets()).map((m) => ({ ...m, maxLeverage: Math.min(m.maxLeverage, env.perpsMaxLeverage), assetMaxLeverage: m.maxLeverage }));
  return json({ items }, { headers: { 'Cache-Control': 'private, max-age=3' } });
});
