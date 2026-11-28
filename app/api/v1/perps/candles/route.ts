import { route, json } from '@/lib/api/http';
import { candles, CANDLE_TFS } from '@/lib/perps/hl';
import { ZyvaError } from '@/types';

export const GET = route({ ratePerSec: 8, name: 'perps-candles' }, async ({ req }) => {
  const u = new URL(req.url);
  const coin = u.searchParams.get('coin') ?? ''; const tf = u.searchParams.get('tf') ?? '15m';
  if (!/^[A-Za-z0-9:_-]{1,20}$/.test(coin)) throw new ZyvaError('BAD_COIN', 'Unknown market', 422);
  if (!CANDLE_TFS.includes(tf)) throw new ZyvaError('BAD_TIMEFRAME', 'Unsupported timeframe', 422);
  return json({ candles: await candles(coin, tf) });
});
