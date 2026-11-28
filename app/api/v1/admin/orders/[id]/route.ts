import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { ZyvaError } from '@/types';

export const GET = adminRoute<{ id: string }>('support', async ({ params }) => {
  const o = await one(
    `SELECT o.id, o.side, o.status, o.tx_hash, o.error_code, o.error_detail, o.slippage_bps, o.created_at, o.updated_at, u.handle, u.id AS user_id,
            q.notional_usd, q.fee_usd, q.fee_bps, q.fee_tier, q.fee_schedule_version, q.disclosure
       FROM orders o JOIN users u ON u.id=o.user_id JOIN quotes q ON q.id=o.quote_id WHERE o.id=$1`, [params.id]);
  if (!o) throw new ZyvaError('NOT_FOUND', 'Order not found', 404);
  const [transitions, fill] = await Promise.all([
    query('SELECT from_status, to_status, at, note FROM order_transitions WHERE order_id=$1 ORDER BY id', [params.id]),
    one('SELECT * FROM fills WHERE order_id=$1', [params.id]),
  ]);
  return json({ order: o, transitions, fill });
});
