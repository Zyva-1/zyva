import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

/**
 * One timeline of everything that moved money on the platform: trades (orders), deposits and withdrawals, newest first.
 * ?type=trade|deposit|withdrawal  ?status=...  ?q=handle-or-tx-hash  ?before=<ISO time> for the next page.
 */
export const GET = adminRoute('support', async ({ req }) => {
  const sp = req.nextUrl.searchParams;
  const type = sp.get('type') || null;
  const status = sp.get('status') || null;
  const q = (sp.get('q') || '').trim() || null;
  const before = sp.get('before') || null;
  const rows = await query(
    `SELECT * FROM (
       SELECT 'trade' AS type, o.id::text AS id, o.created_at AS at, u.handle, o.status, o.tx_hash,
              (o.side || ' ' || COALESCE(t.symbol, '')) AS detail, q.notional_usd AS usd, q.fee_usd AS fee_usd, o.error_code AS error
         FROM orders o JOIN users u ON u.id=o.user_id JOIN quotes q ON q.id=o.quote_id LEFT JOIN tokens t ON t.address = CASE WHEN o.side='buy' THEN q.token_out ELSE q.token_in END
       UNION ALL
       SELECT 'deposit', d.id::text, d.created_at, u.handle, d.status, d.tx_hash,
              (d.asset || CASE WHEN d.supported THEN '' ELSE ' (unsupported)' END), NULL, NULL, NULL
         FROM deposits d JOIN users u ON u.id=d.user_id
       UNION ALL
       SELECT 'deposit', cd.id::text, cd.detected_at, u.handle, 'completed', NULL,
              (cd.asset || ' on ' || cd.chain_id), cd.usd_value, NULL, NULL
         FROM chain_deposits cd JOIN users u ON u.id=cd.user_id
       UNION ALL
       SELECT 'withdrawal', w.id::text, w.created_at, u.handle, w.status, w.tx_hash,
              (w.asset || ' on ' || w.chain_id || ' ' || w.amount::text), w.usd_value, NULL, NULL
         FROM withdrawals w JOIN users u ON u.id=w.user_id
       UNION ALL
       SELECT 'trade', s.id::text, s.created_at, u.handle, s.status, s.tx_hash,
              ('swap ' || s.from_symbol || ' → ' || s.to_symbol || CASE WHEN s.from_chain <> s.to_chain THEN ' (' || s.from_chain || ' → ' || s.to_chain || ')' ELSE ' on ' || s.from_chain END), s.usd_value, s.fee_usd, NULL
         FROM swaps s JOIN users u ON u.id=s.user_id WHERE s.tx_hash IS NOT NULL
     ) x
     WHERE ($1::text IS NULL OR x.type=$1) AND ($2::text IS NULL OR x.status=$2)
       AND ($3::text IS NULL OR x.handle ILIKE '%'||$3||'%' OR x.tx_hash = $3)
       AND ($4::timestamptz IS NULL OR x.at < $4::timestamptz)
     ORDER BY x.at DESC LIMIT 100`, [type, status, q, before]);
  return json({ items: rows, next: rows.length === 100 ? rows[99].at : null });
});
