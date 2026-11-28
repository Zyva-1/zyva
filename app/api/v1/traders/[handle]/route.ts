import { route, json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { aggregateStats, stateFromJson } from '@/lib/pnl/engine';
import { formatUsdMicro } from '@/lib/fees/engine';
import { canViewProfile, tradeVisibleAt } from '@/lib/social/privacy';
import { ZyvaError } from '@/types';

export const GET = route<{ handle: string }>({ auth: false }, async ({ user: viewer, params }) => {
  const u = await one<any>('SELECT id, handle, bio, privacy_mode, trade_delay_s, created_at FROM users WHERE handle=$1 AND status=$2', [params.handle, 'active']);
  const notFound = () => new ZyvaError('NOT_FOUND', 'Trader not found', 404);
  if (!u) throw notFound();
  const isOwner = viewer?.id === u.id;
  const isFollower = viewer ? Boolean(await one('SELECT 1 FROM follows WHERE follower_id=$1 AND followee_id=$2', [viewer.id, u.id])) : false;
  // Private profiles are genuinely hidden: indistinguishable from a handle that doesn't exist.
  if (!canViewProfile(u.privacy_mode, { isOwner, isFollower })) throw notFound();

  const pos = await query<any>('SELECT p.state, t.decimals FROM positions p JOIN tokens t ON t.id=p.token_id WHERE p.user_id=$1', [u.id]);
  const stats = aggregateStats(pos.map((p) => stateFromJson(p.state, p.decimals)));

  const windowed = async (days: number) => {
    const r = await one<{ s: string | null }>(
      `SELECT COALESCE(SUM(pnl_usd),0) AS s FROM feed_items WHERE user_id=$1 AND kind IN ('sell','closed_position') AND created_at > now() - ($2 || ' days')::interval`, [u.id, String(days)]);
    return r?.s ?? '0';
  };

  const trades = await query<any>(
    `SELECT f.id, f.order_id, f.side, f.token_qty, f.price_usd, f.gross_usd, f.block_time, t.symbol, t.address AS mint, t.decimals, fi.pnl_usd
       FROM fills f JOIN tokens t ON t.id=f.token_id LEFT JOIN feed_items fi ON fi.fill_id=f.id
      WHERE f.user_id=$1 ORDER BY f.block_time DESC LIMIT 30`, [u.id]);
  const visible = trades.filter((t) => tradeVisibleAt(new Date(t.block_time), u.trade_delay_s, isOwner)).slice(0, 20);
  const best = await one<any>(`SELECT fi.pnl_usd, t.symbol FROM feed_items fi JOIN tokens t ON t.id=fi.token_id WHERE fi.user_id=$1 AND fi.pnl_usd IS NOT NULL ORDER BY fi.pnl_usd DESC LIMIT 1`, [u.id]);
  const counts = await one<any>(
    `SELECT (SELECT count(*) FROM follows WHERE followee_id=$1) AS followers, (SELECT count(*) FROM follows WHERE follower_id=$1) AS following,
            (SELECT count(*) FROM fills WHERE user_id=$1) AS trades`, [u.id]);

  return json({
    handle: u.handle, bio: u.bio, joinedAt: u.created_at, privacyMode: isOwner ? u.privacy_mode : undefined,
    followers: Number(counts.followers), following: Number(counts.following), tradeCount: Number(counts.trades),
    isFollowing: isFollower, isOwner,
    stats: {
      realizedPnlUsd: { d7: await windowed(7), d30: await windowed(30), all: formatUsdMicro(stats.realizedPnlUsdMicro) },
      winRate: stats.winRateBps / 100, returnPct: stats.returnBps / 100, closedTrades: stats.closedCount,
      bestTrade: best ? { symbol: best.symbol, pnlUsd: best.pnl_usd } : null,
    },
    recentTrades: visible,
    disclaimer: 'Not financial advice. Past performance does not guarantee future results.',
  });
});
