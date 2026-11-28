import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';

const Body = z.object({ endpoint: z.string().url().max(1000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }) });

export const POST = route({}, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  await query(
    `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1,$2,$3,$4)
     ON CONFLICT (endpoint) DO UPDATE SET user_id=$1, p256dh=$3, auth=$4`, [user.id, b.endpoint, b.keys.p256dh, b.keys.auth]);
  return json({ ok: true }, { status: 201 });
});

export const DELETE = route({}, async ({ req, user }) => {
  const { endpoint } = z.object({ endpoint: z.string() }).parse(await req.json());
  await query('DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2', [user.id, endpoint]);
  return json({ ok: true });
});
