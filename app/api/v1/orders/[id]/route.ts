import { route, json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { ZyvaError } from '@/types';
import { trackOrder } from '@/lib/orders/track';

export const GET = route<{ id: string }>({}, async ({ user, params }) => {
  // Check the chain right now instead of waiting for the background worker's next pass: the confirmation shows up as soon as it lands.
  const st = await one<{ status: string }>('SELECT status FROM orders WHERE id=$1 AND user_id=$2', [params.id, user.id]);
  if (st && (st.status === 'submitted' || st.status === 'confirmed')) await trackOrder(params.id).catch(() => undefined);
  const o = await one(
    `SELECT o.id, o.status, o.side, o.tx_hash, o.error_code, o.error_detail, o.created_at, o.updated_at, q.disclosure, q.fee_tier, q.fee_bps
       FROM orders o JOIN quotes q ON q.id=o.quote_id WHERE o.id=$1 AND o.user_id=$2`, [params.id, user.id]);
  if (!o) throw new ZyvaError('ORDER_NOT_FOUND', 'Order not found', 404);
  const fill = await one(
    `SELECT f.amount_in, f.amount_out, f.token_qty, f.price_usd, f.gross_usd, f.fee_amount, f.fee_asset, f.fee_usd, f.fee_tier, f.fee_rate_bps,
            f.fee_schedule_version, f.gas_paid, f.gas_usd, f.block_time, t.symbol, t.address AS mint, t.decimals
       FROM fills f JOIN tokens t ON t.id=f.token_id WHERE f.order_id=$1`, [params.id]);
  const transitions = await query('SELECT from_status, to_status, at FROM order_transitions WHERE order_id=$1 ORDER BY id', [params.id]);
  return json({ order: o, fill, transitions, explorer: o.tx_hash ? `https://solscan.io/tx/${o.tx_hash}` : null });
});
