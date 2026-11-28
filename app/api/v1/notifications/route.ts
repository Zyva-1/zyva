import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';
import { describe } from '@/lib/notify';

export const GET = route({}, async ({ user }) => {
  const rows = await query('SELECT id, kind, payload, read_at, created_at FROM notifications WHERE user_id=$1 AND (deliver_at IS NULL OR deliver_at <= now()) ORDER BY id DESC LIMIT 50', [user.id]);
  const items = rows.map((r: any) => ({ ...r, ...describe(r.kind, r.payload) }));
  const unread = (await query('SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL AND (deliver_at IS NULL OR deliver_at <= now())', [user.id]))[0].n;
  return json({ items, unread });
});
export const POST = route({}, async ({ user }) => {
  await query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL AND (deliver_at IS NULL OR deliver_at <= now())', [user.id]);
  return json({ ok: true });
});
