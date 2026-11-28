import { NextRequest } from 'next/server';
import { getUser } from '@/lib/api/http';
import { query } from '@/lib/db';
import { describe } from '@/lib/notify';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60; // the stream closes itself after ~55s; Vercel must not cut it earlier

/**
 * Server-Sent Events: pushes new notifications and order status changes to the signed-in user.
 * Polls Postgres every 2s per connection and closes after ~55s; EventSource reconnects with Last-Event-ID,
 * so it works on both a long-lived Node server and serverless.
 */
export async function GET(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return new Response('unauthorized', { status: 401 });
  const enc = new TextEncoder();
  let lastId = Number(req.headers.get('last-event-id') ?? req.nextUrl.searchParams.get('since') ?? 0);
  if (!lastId) lastId = Number((await query('SELECT COALESCE(max(id),0) AS m FROM notifications WHERE user_id=$1', [user.id]))[0].m);
  let since = new Date();
  const started = Date.now();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown, id?: number) =>
        controller.enqueue(enc.encode(`${id ? `id: ${id}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      controller.enqueue(enc.encode('retry: 1500\n\n'));
      send('hello', { ok: true });
      let busy = false; // never start a check while the previous one is still waiting on the database
      const tick = async () => {
        if (busy) return; busy = true;
        try {
          // both checks at once (was one after the other: double the wait when the database is far away)
          const [notifs, orders] = await Promise.all([
            query<any>('SELECT id, kind, payload, created_at FROM notifications WHERE user_id=$1 AND id > $2 AND (deliver_at IS NULL OR deliver_at <= now()) ORDER BY id LIMIT 20', [user.id, lastId]),
            query<any>('SELECT id, status, side, tx_hash FROM orders WHERE user_id=$1 AND updated_at > $2', [user.id, since]),
          ]);
          for (const n of notifs) { lastId = Number(n.id); send('notification', { ...n, ...describe(n.kind, n.payload) }, lastId); }
          since = new Date(Date.now() - 500);
          for (const o of orders) send('order', o);
          if (!notifs.length && !orders.length) controller.enqueue(enc.encode(': ping\n\n'));
        } catch { /* transient db error: next tick retries */ } finally { busy = false; }
      };
      const iv = setInterval(async () => {
        if (Date.now() - started > 55_000 || req.signal.aborted) { clearInterval(iv); try { controller.close(); } catch {} return; }
        await tick();
      }, 3000);
      req.signal.addEventListener('abort', () => { clearInterval(iv); try { controller.close(); } catch {} });
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' } });
}
