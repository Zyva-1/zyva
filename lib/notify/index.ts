import type { PoolClient } from 'pg';
import { query } from '@/lib/db';

export type NotifKind =
  | 'trade.confirmed' | 'trade.failed' | 'deposit.completed' | 'withdrawal.confirmed' | 'swap.confirmed' | 'swap.failed'
  | 'limit.triggered' | 'limit.filled' | 'limit.failed' | 'alert.price' | 'perp.filled' | 'perp.risk' | 'follower.new' | 'followed.trade' | 'smart.buy' | 'referral.joined' | 'referral.paid' | 'announcement';

/** which preference column gates which kind */
const PREF: Record<string, 'trade_fills' | 'money_moves' | 'new_followers' | 'followed_trades' | 'smart_money' | null> = {
  'trade.confirmed': 'trade_fills', 'trade.failed': 'trade_fills', 'limit.triggered': 'trade_fills', 'limit.filled': 'trade_fills', 'limit.failed': 'trade_fills', 'swap.confirmed': 'trade_fills', 'swap.failed': 'trade_fills', 'perp.filled': 'trade_fills', 'perp.risk': null,
  'deposit.completed': 'money_moves', 'withdrawal.confirmed': 'money_moves',
  'alert.price': null, 'follower.new': 'new_followers', 'followed.trade': 'followed_trades', 'smart.buy': 'smart_money',
  'referral.joined': 'new_followers', 'referral.paid': null, announcement: null,
};
export const prefFor = (kind: string) => PREF[kind] ?? null;

type Q = Pick<PoolClient, 'query'>;

/** Insert an in-app notification if the user's preference allows it. Push/email delivery is done by the worker. */
export async function notify(c: Q | null, userId: string, kind: NotifKind, payload: Record<string, unknown>) {
  const col = prefFor(kind);
  const sql = col
    ? `INSERT INTO notifications (user_id,kind,payload)
       SELECT $1,$2,$3 WHERE COALESCE((SELECT ${col} FROM notification_prefs WHERE user_id=$1), TRUE)`
    : `INSERT INTO notifications (user_id,kind,payload) VALUES ($1,$2,$3)`;
  const params = [userId, kind, JSON.stringify(payload)];
  if (c) await c.query(sql, params); else await query(sql, params);
}

/** Notify followers (up to a cap) that a followed trader made a notable trade. Respects privacy and trade delay. */
export async function notifyFollowersOfTrade(c: Q, traderId: string, p: { handle: string; kind: string; symbol: string; mint: string; usd: string; pnlUsd?: string | null }) {
  // A trader's trade delay applies to alerts too: followers hear about it only after the delay (deliver_at), so it cannot be front-run.
  await c.query(
    `INSERT INTO notifications (user_id,kind,payload,deliver_at)
     SELECT f.follower_id, 'followed.trade', $2::jsonb, CASE WHEN u.trade_delay_s > 0 THEN now() + make_interval(secs => u.trade_delay_s) END
       FROM follows f
       JOIN users u ON u.id = f.followee_id
      WHERE f.followee_id = $1 AND u.privacy_mode <> 'private' AND u.status = 'active'
        AND COALESCE((SELECT followed_trades FROM notification_prefs WHERE user_id = f.follower_id), TRUE)
      LIMIT 1000`,
    [traderId, JSON.stringify(p)],
  );
}

const LIMIT_NAME: Record<string, string> = { limit_buy: 'Limit buy', limit_sell: 'Limit sell', take_profit: 'Take profit', stop_loss: 'Stop loss' };
export function describe(kind: string, p: any): { title: string; body: string; url: string } {
  switch (kind) {
    case 'trade.confirmed': return { title: 'Trade confirmed', body: `${p.side === 'sell' ? 'Sold' : 'Bought'} ${p.symbol}${Number.isFinite(Number(p.usd)) && p.usd != null ? ` · $${Number(p.usd).toFixed(2)}` : ''}`, url: '/transactions' };
    case 'perp.filled': return { title: p.action === 'close' ? 'Position closed' : 'Position opened', body: `${String(p.coin)} ${p.side} · $${Number(p.usd).toFixed(2)}${p.pnl != null ? ` · PnL ${Number(p.pnl) >= 0 ? '+' : '−'}$${Math.abs(Number(p.pnl)).toFixed(2)}` : ''}`, url: '/perps' };
    case 'perp.risk': return { title: `${p.coin} ${p.side} is close to liquidation`, body: `Price is ${(Number(p.distance) * 100).toFixed(1)}% from liquidation. Add funds or close some of it.`, url: '/perps' };
    case 'limit.triggered': return { title: `${LIMIT_NAME[p.kind] ?? 'Order'} triggered`, body: `${p.symbol} reached $${Number(p.price).toPrecision(4)}. Placing your trade now`, url: '/orders' };
    case 'limit.filled': return { title: `${LIMIT_NAME[p.kind] ?? 'Order'} filled`, body: `${p.symbol}: your ${String(LIMIT_NAME[p.kind] ?? 'order').toLowerCase()} went through`, url: '/orders' };
    case 'limit.failed': return { title: `${LIMIT_NAME[p.kind] ?? 'Order'} did not go through`, body: `${p.symbol}: ${p.reason ?? 'it could not be placed'}`, url: '/orders' };
    case 'alert.price': {
      const money = (n: number) => `$${Number(n).toLocaleString('en', { maximumSignificantDigits: 5 })}`;
      const win = p.windowMin === 5 ? '5 min' : p.windowMin === 60 ? '1 hour' : '24 hours';
      const what: Record<string, string> = {
        price_above: `rose above ${money(p.target)}`, price_below: `fell below ${money(p.target)}`,
        mcap_above: `market cap passed ${money(p.target)}`, mcap_below: `market cap dropped under ${money(p.target)}`,
        pct_move: `moved ${p.target}% within ${win}`,
      };
      return { title: `${p.symbol} alert`, body: `${p.symbol} ${what[String(p.kind)] ?? 'hit your target'} · now ${money(p.price)}`, url: `/trade/${p.mint}` };
    }
    case 'trade.failed': return { title: 'Trade failed', body: `Your ${p.side} of ${p.symbol} did not go through`, url: '/transactions' };
    case 'deposit.completed': return { title: 'Deposit received', body: p.supported === false ? 'Unsupported asset received' : p.chain && p.amount ? `${Number(p.amount).toLocaleString('en', { maximumSignificantDigits: 6 })} ${p.asset} received on ${p.chain}` : `${p.asset} deposit completed`, url: '/transactions' };
    case 'swap.confirmed': return { title: 'Swap complete', body: `${p.from} → ${p.to} is done`, url: '/transactions' };
    case 'swap.failed': return { title: 'Swap failed', body: `${p.from} → ${p.to} did not go through`, url: '/transactions' };
    case 'withdrawal.confirmed': return { title: 'Withdrawal sent', body: `${p.asset} withdrawal confirmed`, url: '/transactions' };
    case 'smart.buy': return { title: `Smart money is buying ${p.symbol}`, body: `${p.wallets} trusted wallets bought about $${Number(p.usd).toLocaleString('en')} in the last 30 min`, url: `/trade/${p.mint}` };
    case 'follower.new': return { title: 'New follower', body: `@${p.handle} followed you`, url: `/u/${p.handle}` };
    case 'followed.trade': {
      const verb: Record<string, string> = { new_position: 'opened', buy: 'bought more', sell: 'sold some', closed_position: 'closed' };
      const pnl = Number(p.pnlUsd);
      const exit = p.kind === 'sell' || p.kind === 'closed_position';
      return {
        title: exit ? `@${p.handle} is exiting ${p.symbol ?? 'a token'}` : `@${p.handle} made a move`,
        body: `${verb[String(p.kind)] ?? 'traded'} ${p.symbol ?? 'a token'}${Number.isFinite(Number(p.usd)) && p.usd != null ? ` · $${Math.round(Number(p.usd))}` : ''}${exit && p.pnlUsd != null && Number.isFinite(pnl) ? ` · ${pnl >= 0 ? '+' : '−'}$${Math.abs(Math.round(pnl))} PnL` : ''}`,
        url: p.mint ? `/trade/${p.mint}` : `/u/${p.handle}`,
      };
    }
    case 'referral.paid': return { title: 'Referral earnings paid', body: `$${Number(p.amountUsd).toFixed(2)} USDC was sent to your wallet`, url: '/rewards' };
    case 'referral.joined': return { title: 'Your invite joined', body: `@${p.handle} signed up with your link`, url: '/rewards' };
    case 'announcement': return { title: 'Zyva', body: p.message ?? '', url: '/home' };
    default: return { title: 'Zyva', body: kind, url: '/home' };
  }
}
