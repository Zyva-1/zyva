import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';
import { tradeVisibleAt } from '@/lib/social/privacy';

/** Trade tape: recent Zyva fills on this token. Only PUBLIC profiles appear, and respect each trader's trade delay. */
export const GET = route<{ mint: string }>({ auth: false }, async ({ params }) => {
  const rows = await query<any>(
    `SELECT f.id, f.side, f.gross_usd, f.block_time, u.handle, u.trade_delay_s
       FROM fills f JOIN tokens t ON t.id=f.token_id JOIN users u ON u.id=f.user_id
      WHERE t.address=$1 AND u.privacy_mode='public' AND u.status='active' ORDER BY f.block_time DESC LIMIT 40`, [params.mint]);
  const items = rows.filter((r) => tradeVisibleAt(new Date(r.block_time), r.trade_delay_s, false)).slice(0, 15)
    .map(({ trade_delay_s, ...r }) => r);
  return json({ items });
});
