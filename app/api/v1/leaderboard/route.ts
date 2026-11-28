import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';

const WINDOWS: Record<string, string> = { '24h': '1 day', '7d': '7 days', '30d': '30 days', all: '100 years' };

/**
 * Leaderboard of realized PnL from closed/sold trades. Only public profiles appear; private and
 * followers-only traders never do. Requires >= 3 sells in the window so one lucky trade can't top it.
 */
export const GET = route({ auth: false }, async ({ req, user }) => {
  const w = req.nextUrl.searchParams.get('window') ?? '7d';
  const interval = WINDOWS[w] ?? WINDOWS['7d'];
  const rows = await query(
    `SELECT u.handle, sum(fi.pnl_usd) AS pnl_usd, count(*) AS sells,
            round(100.0 * count(*) FILTER (WHERE fi.pnl_usd > 0) / count(*), 0) AS win_rate,
            (SELECT count(*) FROM follows WHERE followee_id = u.id) AS followers,
            EXISTS (SELECT 1 FROM follows WHERE follower_id = $2 AND followee_id = u.id) AS is_following
       FROM feed_items fi JOIN users u ON u.id = fi.user_id
      WHERE fi.pnl_usd IS NOT NULL AND fi.created_at > now() - $1::interval
        AND u.privacy_mode = 'public' AND u.status = 'active'
      GROUP BY u.id, u.handle HAVING count(*) >= 3
      ORDER BY sum(fi.pnl_usd) DESC LIMIT 50`, [interval, user?.id ?? null]);
  return json({ window: w, items: rows.map((r: any, i: number) => ({ rank: i + 1, ...r })), disclaimer: 'Realized PnL only. Not financial advice.' });
});
