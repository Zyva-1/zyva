import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { one, query } from '@/lib/db';

/** ?days=1|7|30|0 (0 = all time). Cards that count events use that window; "in flight / waiting / pending" cards always show right now. */
export const GET = adminRoute('support', async ({ req }) => {
  const d = Number(new URL(req.url).searchParams.get('days'));
  const days = [1, 7, 30, 0].includes(d) ? d : 1;
  const ago = (col: string) => (days ? `${col} > now() - interval '${days} days'` : 'TRUE');
  const chartDays = days === 0 ? 90 : Math.max(days, 14);
  const [users, orders, vol, withdrawals, deposits, failed, daily, swaps] = await Promise.all([
    one(`SELECT count(*) AS total, count(*) FILTER (WHERE ${ago('created_at')}) AS new24h,
                count(*) FILTER (WHERE status='suspended') AS suspended FROM users`),
    query(`SELECT status, count(*) AS n FROM orders WHERE ${ago('created_at')} GROUP BY status`),
    one(`SELECT COALESCE(sum(gross_usd),0) AS volume24h, COALESCE(sum(fee_usd),0) AS fees24h, count(*) AS fills24h
           FROM fills WHERE ${ago('block_time')}`),
    one(`SELECT count(*) FILTER (WHERE status IN ('held','pending')) AS waiting, count(*) FILTER (WHERE status='submitted') AS inflight FROM withdrawals`),
    one(`SELECT count(*) FILTER (WHERE status='pending') AS pending, count(*) FILTER (WHERE NOT supported) AS unsupported FROM deposits`),
    one(`SELECT count(*) AS n FROM orders WHERE status IN ('failed','rejected','expired') AND ${ago('created_at')}`),
    query(`SELECT date_trunc('day', block_time)::date AS day, sum(gross_usd) AS volume, sum(fee_usd) AS fees, count(*) AS trades
             FROM fills WHERE block_time > now() - interval '${chartDays} days' GROUP BY 1 ORDER BY 1`),
    one(`SELECT count(*) FILTER (WHERE status='submitted') AS inflight, count(*) FILTER (WHERE status='failed' AND tx_hash IS NOT NULL AND ${ago('created_at')}) AS failed24h,
                count(*) FILTER (WHERE status='submitted' AND created_at < now() - interval '2 hours') AS stuck FROM swaps`),
  ]);
  const open = await one(`SELECT count(*) AS n FROM orders WHERE status IN ('submitted','confirmed')`);
  return json({ days, users, orders24h: orders, volume: vol, withdrawals, deposits, failedOrders24h: failed?.n ?? 0, openOrders: open?.n ?? 0, daily, swaps });
});
