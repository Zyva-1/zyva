import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

export const GET = adminRoute('support', async ({ req }) => {
  const status = req.nextUrl.searchParams.get('status');
  const cursor = req.nextUrl.searchParams.get('cursor');
  const rows = await query(
    `SELECT o.id, o.side, o.status, o.tx_hash, o.error_code, o.created_at, o.updated_at, u.handle, q.notional_usd, q.fee_usd
       FROM orders o JOIN users u ON u.id=o.user_id JOIN quotes q ON q.id=o.quote_id
      WHERE ($1::text IS NULL OR o.status=$1) AND ($2::timestamptz IS NULL OR o.created_at < $2::timestamptz)
      ORDER BY o.created_at DESC LIMIT 50`, [status, cursor]);
  return json({ items: rows, nextCursor: rows.length === 50 ? rows[49].created_at : null });
});
