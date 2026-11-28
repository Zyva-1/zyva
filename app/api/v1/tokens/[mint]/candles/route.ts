import { route, json } from '@/lib/api/http';
import { getTokenPair } from '@/lib/market-data/dexscreener';
import { getCandles, getSparkCandles, isTimeframe } from '@/lib/market-data/geckoterminal';
import { ZyvaError } from '@/types';

export const GET = route<{ mint: string }>({ auth: false }, async ({ req, params }) => {
  const tf = req.nextUrl.searchParams.get('tf') ?? '5m';
  if (!isTimeframe(tf)) throw new ZyvaError('VALIDATION_ERROR', 'Invalid timeframe', 422);
  const pair = await getTokenPair(params.mint);
  if (!pair) throw new ZyvaError('TOKEN_NOT_FOUND', 'No market found for this token', 404);
  if (!pair.pairAddress) return json({ tf, candles: [] }); // new token, no pool indexed yet
  if (req.nextUrl.searchParams.get('spark') === '1') {
    const c = getSparkCandles(pair.pairAddress, tf, params.mint);
    return json({ tf, candles: c ?? [], pending: c === null });
  }
  return json({ tf, candles: await getCandles(pair.pairAddress, tf, 300, params.mint) });
});
