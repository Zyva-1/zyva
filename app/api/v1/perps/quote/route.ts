import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { quoteOrder } from '@/lib/perps/service';

const Body = z.object({ coin: z.string().min(1).max(20), isBuy: z.boolean(), marginUsd: z.number().positive().finite(), leverage: z.number().int().min(1).max(50) });
/** Preview before the user taps: size, fee, liquidation price. Same maths as the real order. */
export const POST = route({ ratePerSec: 8, name: 'perps-quote' }, async ({ req }) => {
  const q = await quoteOrder(Body.parse(await req.json()));
  return json({ coin: q.market.coin, leverage: q.leverage, price: q.mid, size: q.size, notional: q.notional, margin: q.margin, liquidationPx: q.liquidationPx, fees: q.fees, maxLeverage: Math.min(q.market.maxLeverage, Number(process.env.PERPS_MAX_LEVERAGE ?? 10)) });
});
