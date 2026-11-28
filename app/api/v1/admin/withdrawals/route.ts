import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

export const GET = adminRoute('support', async ({ req }) => {
  const status = req.nextUrl.searchParams.get('status');
  const rows = await query(
    `SELECT w.id, w.asset, w.chain_id, w.amount, w.usd_value, w.to_address, w.status, w.release_at, w.tx_hash, w.created_at, u.handle
       FROM withdrawals w JOIN users u ON u.id=w.user_id
      WHERE ($1::text IS NULL OR w.status=$1) ORDER BY w.created_at DESC LIMIT 100`, [status]);
  return json({ items: rows });
});
