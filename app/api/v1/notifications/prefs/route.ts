import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one, query } from '@/lib/db';

const DEFAULTS = { trade_fills: true, money_moves: true, new_followers: true, followed_trades: true, smart_money: true, push_enabled: true, email_enabled: true };

export const GET = route({}, async ({ user }) =>
  json({ prefs: (await one('SELECT trade_fills, money_moves, new_followers, followed_trades, smart_money, push_enabled, email_enabled FROM notification_prefs WHERE user_id=$1', [user.id])) ?? DEFAULTS }));

const Body = z.object({
  trade_fills: z.boolean(), money_moves: z.boolean(), new_followers: z.boolean(),
  followed_trades: z.boolean(), smart_money: z.boolean().default(true), push_enabled: z.boolean(), email_enabled: z.boolean(),
});
export const PUT = route({}, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  await query(
    `INSERT INTO notification_prefs (user_id, trade_fills, money_moves, new_followers, followed_trades, smart_money, push_enabled, email_enabled)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (user_id) DO UPDATE SET trade_fills=$2, money_moves=$3, new_followers=$4, followed_trades=$5, smart_money=$6, push_enabled=$7, email_enabled=$8`,
    [user.id, b.trade_fills, b.money_moves, b.new_followers, b.followed_trades, b.smart_money, b.push_enabled, b.email_enabled]);
  return json({ ok: true });
});
