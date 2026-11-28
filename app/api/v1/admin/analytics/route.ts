import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { one, query } from '@/lib/db';

/** Platform numbers for 24 hours, 7 days, 30 days and all time. Everything comes from recorded rows, never estimates. */
export const GET = adminRoute('support', async () => {
  const win = (col: string, extra = '') => `
    COALESCE(sum(${extra || '1'}) FILTER (WHERE ${col} > now() - interval '24 hours'),0) AS d1,
    COALESCE(sum(${extra || '1'}) FILTER (WHERE ${col} > now() - interval '7 days'),0) AS d7,
    COALESCE(sum(${extra || '1'}) FILTER (WHERE ${col} > now() - interval '30 days'),0) AS d30,
    COALESCE(sum(${extra || '1'}),0) AS total`;
  const [spotVol, spotFees, spotTrades, swaps, perps, signups, deposits, withdrawals, active, topTokens, topTraders, referral] = await Promise.all([
    one(`SELECT ${win('block_time', 'gross_usd')} FROM fills`),
    one(`SELECT ${win('block_time', 'fee_usd')} FROM fills`),
    one(`SELECT ${win('block_time')} FROM fills`),
    one(`SELECT ${win('created_at', 'usd_value')} FROM swaps WHERE status IN ('submitted','confirmed')`).catch(() => null),
    one(`SELECT ${win('created_at', 'notional_usd')} FROM perp_events WHERE kind IN ('open','close') AND status='ok'`).catch(() => null),
    one(`SELECT ${win('created_at')} FROM users`),
    one(`SELECT ${win('created_at')} FROM deposits WHERE supported`),
    one(`SELECT ${win('created_at', 'usd_value')} FROM withdrawals WHERE status NOT IN ('failed','cancelled')`).catch(() => null),
    one(`SELECT count(DISTINCT user_id) FILTER (WHERE block_time > now() - interval '24 hours')::int AS d1,
                 count(DISTINCT user_id) FILTER (WHERE block_time > now() - interval '7 days')::int AS d7,
                 count(DISTINCT user_id) FILTER (WHERE block_time > now() - interval '30 days')::int AS d30 FROM fills`),
    query(`SELECT t.symbol, t.address, sum(f.gross_usd) AS volume, count(*)::int AS trades FROM fills f JOIN tokens t ON t.id=f.token_id
            WHERE f.block_time > now() - interval '7 days' GROUP BY 1,2 ORDER BY 3 DESC LIMIT 8`),
    query(`SELECT u.id, u.handle, sum(f.gross_usd) AS volume, sum(f.fee_usd) AS fees, count(*)::int AS trades FROM fills f JOIN users u ON u.id=f.user_id
            WHERE f.block_time > now() - interval '7 days' GROUP BY 1,2 ORDER BY 3 DESC LIMIT 8`),
    one(`SELECT COALESCE(sum(amount_usd) FILTER (WHERE status='accrued'),0) AS owed FROM referral_commissions`),
  ]);
  return json({ spotVol, spotFees, spotTrades, swaps, perps, signups, deposits, withdrawals, active, topTokens, topTraders, referralOwed: referral?.owed ?? 0 });
});
