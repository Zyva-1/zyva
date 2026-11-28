import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';

/** Top Zyva holders of a token: users with an open position and a PUBLIC profile. Wallet addresses are never returned. */
export const GET = route<{ mint: string }>({ auth: false }, async ({ params }) => {
  const rows = await query<any>(
    `SELECT u.handle, p.qty / power(10, t.decimals) AS qty, p.avg_cost_usd, p.realized_pnl_usd, p.opened_at
       FROM positions p JOIN tokens t ON t.id=p.token_id JOIN users u ON u.id=p.user_id
      WHERE t.address=$1 AND p.qty > 0 AND u.privacy_mode='public' AND u.status='active'
      ORDER BY p.qty DESC LIMIT 10`, [params.mint]);
  return json({ items: rows.map((r) => ({ handle: r.handle, qty: String(r.qty), avg_cost_usd: String(r.avg_cost_usd), realized_pnl_usd: String(r.realized_pnl_usd), opened_at: r.opened_at })) });
});
