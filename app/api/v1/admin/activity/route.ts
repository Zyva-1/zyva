import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

/**
 * Everything that happened on the platform, newest first, in one list: trades, swaps, perps, deposits, withdrawals and signups.
 * ?type=trade|swap|perp|deposit|withdrawal|signup  ?user=<id>  ?limit=1-200
 */
export const GET = adminRoute('support', async ({ req }) => {
  const sp = new URL(req.url).searchParams;
  const type = sp.get('type') ?? '';
  const user = sp.get('user');
  const u = user && /^[0-9a-f-]{36}$/i.test(user) ? user : null;
  // one person's full history can be longer than the platform-wide feed
  const limit = Math.min(u ? 500 : 200, Math.max(1, Number(sp.get('limit')) || 60));
  const rows = await query(
    `SELECT a.*, usr.handle FROM (
       SELECT 'trade' AS type, f.block_time AS at, f.user_id, f.side AS label, t.symbol AS asset, f.gross_usd AS usd, f.fee_usd AS fee, 'filled' AS status, o.tx_hash AS ref
         FROM fills f JOIN tokens t ON t.id=f.token_id JOIN orders o ON o.id=f.order_id
       UNION ALL
       SELECT 'swap', s.created_at, s.user_id, s.engine, NULL, s.usd_value, s.fee_usd, s.status, s.tx_hash FROM swaps s
       UNION ALL
       SELECT 'perp', p.created_at, p.user_id, concat(p.kind, ' ', CASE WHEN p.is_buy THEN 'long' WHEN p.is_buy = false THEN 'short' ELSE '' END), p.coin, p.notional_usd, NULL, p.status, NULL FROM perp_events p WHERE p.kind IN ('open','close','withdraw')
       UNION ALL
       SELECT 'deposit', d.created_at, d.user_id, CASE WHEN d.supported THEN 'deposit' ELSE 'unsupported deposit' END, d.asset, NULL, NULL, d.status, d.tx_hash FROM deposits d
       UNION ALL
       SELECT 'withdrawal', w.created_at, w.user_id, 'withdrawal', w.asset, w.usd_value, NULL, w.status, w.tx_hash FROM withdrawals w
       UNION ALL
       SELECT 'signup', x.created_at, x.id, 'joined', NULL, NULL, NULL, 'ok', NULL FROM users x
     ) a JOIN users usr ON usr.id = a.user_id
     WHERE ($1 = '' OR a.type = $1) AND ($2::uuid IS NULL OR a.user_id = $2::uuid)
     ORDER BY a.at DESC LIMIT $3`,
    [type, u, limit]);
  return json({ items: rows });
});
