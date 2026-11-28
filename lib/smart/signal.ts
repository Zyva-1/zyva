import { query, one } from '@/lib/db';

export const SMART_MIN_WALLETS = () => Math.max(1, Number(process.env.SMART_MIN_WALLETS ?? 2));
export const SMART_MIN_USD = () => Number(process.env.SMART_MIN_USD ?? 50);
export const SMART_WINDOW_MIN = 30;       // buys this close together count as one signal
export const SMART_COOLDOWN_H = 6;        // a user hears about the same token at most once per this
export const SMART_DAILY_CAP = 5;         // and at most this many smart-money alerts per day

const STABLES = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNyFNFKpYzKd9oN1Pn']);
export const isQuoteMint = (m: string) => STABLES.has(m);

/** Pure: does this set of recent buys count as a signal? Distinct wallets, each meeting the minimum size. */
export function isSignal(buys: { wallet: string; usd: number }[], minWallets = SMART_MIN_WALLETS(), minUsd = SMART_MIN_USD()) {
  const w = new Set(buys.filter((b) => b.usd >= minUsd).map((b) => b.wallet));
  return w.size >= minWallets;
}

export interface SmartBuy { wallet: string; label?: string; mint: string; symbol?: string; usd: number; sig: string; at?: Date }

/** Stores a buy (ignores repeats) and, if it completes a signal, alerts users. Returns true if an alert round was triggered. */
export async function recordSmartBuy(b: SmartBuy): Promise<boolean> {
  if (isQuoteMint(b.mint) || b.usd < SMART_MIN_USD()) return false;
  const ins = await one(
    `INSERT INTO smart_buys (wallet,label,mint,symbol,usd,tx_sig,at) VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7,now()))
     ON CONFLICT (tx_sig, wallet) DO NOTHING RETURNING id`, [b.wallet, b.label ?? '', b.mint, b.symbol ?? '', b.usd.toFixed(8), b.sig, b.at ?? null]);
  if (!ins) return false;
  const recent = await query<{ wallet: string; usd: string; symbol: string }>(
    `SELECT wallet, usd, symbol FROM smart_buys WHERE mint=$1 AND at > now() - make_interval(mins => $2)`, [b.mint, SMART_WINDOW_MIN]);
  if (!isSignal(recent.map((r) => ({ wallet: r.wallet, usd: Number(r.usd) })))) return false;
  const wallets = new Set(recent.map((r) => r.wallet)).size;
  const total = recent.reduce((s, r) => s + Number(r.usd), 0);
  await alertUsers(b.mint, recent.find((r) => r.symbol)?.symbol || b.symbol || 'a token', wallets, total);
  return true;
}

async function alertUsers(mint: string, symbol: string, wallets: number, totalUsd: number) {
  await query(
    `WITH picked AS (
       SELECT u.id FROM users u
        WHERE u.status='active'
          AND COALESCE((SELECT smart_money FROM notification_prefs WHERE user_id=u.id), TRUE)
          AND NOT EXISTS (SELECT 1 FROM smart_alerts a WHERE a.user_id=u.id AND a.mint=$1 AND a.at > now() - make_interval(hours => $3))
          AND (SELECT count(*) FROM smart_alerts a WHERE a.user_id=u.id AND a.at > now() - interval '1 day') < $4
        LIMIT 2000),
     mark AS (
       INSERT INTO smart_alerts (user_id, mint) SELECT id, $1 FROM picked
       ON CONFLICT (user_id, mint) DO UPDATE SET at=now() RETURNING user_id)
     INSERT INTO notifications (user_id, kind, payload)
     SELECT user_id, 'smart.buy', $2::jsonb FROM mark`,
    [mint, JSON.stringify({ mint, symbol, wallets, usd: Math.round(totalUsd) }), SMART_COOLDOWN_H, SMART_DAILY_CAP]);
}

/** A Zyva trader counts as "good" if public, active, with no trade delay set (a delay means they do not want followers acting on their buys), and proven over 30 days: 5+ closed sells, 55%+ wins, net positive. */
export async function isGoodTrader(userId: string): Promise<{ handle: string } | null> {
  return one<{ handle: string }>(
    `SELECT u.handle FROM users u JOIN feed_items fi ON fi.user_id=u.id
      WHERE u.id=$1 AND u.privacy_mode='public' AND u.status='active' AND u.trade_delay_s = 0 AND fi.pnl_usd IS NOT NULL AND fi.created_at > now() - interval '30 days'
      GROUP BY u.handle HAVING count(*) >= 5 AND sum(fi.pnl_usd) > 0
         AND count(*) FILTER (WHERE fi.pnl_usd > 0) * 100.0 / count(*) >= 55`, [userId]);
}

/** Tokens with a live signal in the last N hours, strongest first. */
export async function activeSignals(hours = 6, limit = 20) {
  return query(
    `SELECT sb.mint, max(sb.symbol) AS symbol, count(DISTINCT sb.wallet)::int AS wallets, sum(sb.usd) AS usd, max(sb.at) AS last_at,
            (array_agg(sb.label ORDER BY sb.at DESC) FILTER (WHERE sb.label <> ''))[1:3] AS who,
            t.logo_url
       FROM smart_buys sb LEFT JOIN tokens t ON t.address = sb.mint
      WHERE sb.at > now() - make_interval(hours => $1)
      GROUP BY sb.mint, t.logo_url
     HAVING count(DISTINCT sb.wallet) >= $2
      ORDER BY count(DISTINCT sb.wallet) DESC, max(sb.at) DESC LIMIT $3`, [hours, SMART_MIN_WALLETS(), limit]);
}
