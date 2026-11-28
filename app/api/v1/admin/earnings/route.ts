import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

const csv = (rows: Record<string, unknown>[]) => {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  return [cols.join(','), ...rows.map((r) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(','))].join('\n');
};

/** What Zyva earned. Every number comes from recorded fills (fee_usd), never from estimates. ?days=30 (1-365), ?format=csv for the daily table. */
export const GET = adminRoute('support', async ({ req }) => {
  const sp = new URL(req.url).searchParams;
  const days = Math.min(365, Math.max(1, Number(sp.get('days')) || 30));
  const W = `f.block_time > now() - make_interval(days => $1)`;
  const [totals, daily, byTier, byAsset, byToken, topPayers, periods, swaps] = await Promise.all([
    query(`SELECT COALESCE(sum(f.fee_usd),0) AS fees, COALESCE(sum(f.gross_usd),0) AS volume, count(*)::int AS trades, count(DISTINCT f.user_id)::int AS traders,
                  COALESCE(sum(f.gas_usd),0) AS network_fees_paid_by_users
             FROM fills f WHERE ${W}`, [days]),
    query(`SELECT f.block_time::date AS day, sum(f.fee_usd) AS fees, sum(f.gross_usd) AS volume, count(*)::int AS trades
             FROM fills f WHERE ${W} GROUP BY 1 ORDER BY 1 DESC`, [days]),
    query(`SELECT f.fee_tier AS tier, f.fee_rate_bps AS rate_bps, sum(f.fee_usd) AS fees, sum(f.gross_usd) AS volume, count(*)::int AS trades
             FROM fills f WHERE ${W} GROUP BY 1,2 ORDER BY 1`, [days]),
    query(`SELECT f.fee_asset AS asset, sum(f.fee_usd) AS fees, count(*)::int AS trades FROM fills f WHERE ${W} GROUP BY 1 ORDER BY 2 DESC`, [days]),
    query(`SELECT t.symbol, t.address, sum(f.fee_usd) AS fees, sum(f.gross_usd) AS volume, count(*)::int AS trades
             FROM fills f JOIN tokens t ON t.id = f.token_id WHERE ${W} GROUP BY 1,2 ORDER BY 3 DESC LIMIT 10`, [days]),
    query(`SELECT u.handle, sum(f.fee_usd) AS fees, sum(f.gross_usd) AS volume, count(*)::int AS trades
             FROM fills f JOIN users u ON u.id = f.user_id WHERE ${W} GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, [days]),
    query(`SELECT COALESCE(sum(fee_usd) FILTER (WHERE block_time > now() - interval '24 hours'),0) AS d1,
                  COALESCE(sum(fee_usd) FILTER (WHERE block_time > now() - interval '7 days'),0) AS d7,
                  COALESCE(sum(fee_usd) FILTER (WHERE block_time > now() - interval '30 days'),0) AS d30,
                  COALESCE(sum(fee_usd),0) AS all_time FROM fills f`),
    // Cross-chain swaps (LI.FI / THORChain). The fee is taken by that network, so this is the fee Zyva quoted, not a balance we can read.
    query(`SELECT s.engine, count(*)::int AS swaps, COALESCE(sum(s.usd_value),0) AS volume, COALESCE(sum(s.fee_usd),0) AS fees
             FROM swaps s WHERE s.status IN ('submitted','confirmed') AND s.created_at > now() - make_interval(days => $1) GROUP BY 1 ORDER BY 1`, [days]),
  ]);
  if (sp.get('format') === 'csv') {
    return new Response(csv(daily as any[]), { headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="zyva-earnings-${days}d.csv"` } });
  }
  return json({ days, totals: totals[0], periods: periods[0], daily, byTier, byAsset, byToken, topPayers, swaps });
});
