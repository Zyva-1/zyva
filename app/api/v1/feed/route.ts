import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';
import { tradeVisibleAt } from '@/lib/social/privacy';

const MIN_USD = Number(process.env.FEED_MIN_USD ?? 20);

/** Activity feed: notable buys/sells, new positions, closed positions from traders you follow. Cursor = feed item id. */
export const GET = route({}, async ({ req, user }) => {
  const cursor = req.nextUrl.searchParams.get('cursor');
  const rows = await query<any>(
    `SELECT fi.id, fi.kind, fi.usd_value, fi.pnl_usd, fi.created_at, u.handle, u.trade_delay_s, t.symbol, t.address AS mint, t.logo_url
       FROM feed_items fi
       JOIN follows f ON f.followee_id = fi.user_id AND f.follower_id = $1
       JOIN users u ON u.id = fi.user_id AND u.privacy_mode <> 'private' AND u.status='active'
       JOIN tokens t ON t.id = fi.token_id
      WHERE fi.usd_value >= $2 AND ($3::bigint IS NULL OR fi.id < $3::bigint)
      ORDER BY fi.id DESC LIMIT 60`, [user.id, MIN_USD, cursor]);
  const items = rows.filter((r) => tradeVisibleAt(new Date(r.created_at), r.trade_delay_s, false)).slice(0, 30)
    // one-tap Buy / View token pre-fills the trade panel (manual copy, never auto-copy)
    .map((r) => ({ ...r, action: { type: 'view', href: `/trade/${r.mint}` } }));
  return json({ items, nextCursor: rows.length === 60 ? String(rows[rows.length - 1].id) : null });
});
