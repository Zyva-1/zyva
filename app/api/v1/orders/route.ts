import { z } from 'zod';
import { after } from 'next/server';
import { route, json } from '@/lib/api/http';
import { withIdempotency } from '@/lib/api/idempotency';
import { executeQuote } from '@/lib/orders/execute';
import { pollOrder } from '@/lib/orders/track';

export const maxDuration = 60;

const Body = z.object({ quoteId: z.string().uuid() });

export const POST = route({ ratePerSec: 3, name: 'orders' }, async ({ req, user }) => {
  const body = Body.parse(await req.json());
  const key = req.headers.get('idempotency-key');
  const out = await withIdempotency(user.id, key, 'POST /orders', body, async () => {
    const r = await executeQuote(user.id, body.quoteId);
    return { status: 202, data: r };
  });
  // Tracking continues after the response (fill decode, PnL). The worker sweeps anything left open.
  if (!out.replayed) after(() => pollOrder(out.data.orderId).then(() => undefined));
  return json(out.data, { status: out.status });
});
