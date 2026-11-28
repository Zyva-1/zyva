import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

export const GET = adminRoute('support', async ({ req }) => {
  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().toLowerCase();
  const cursor = req.nextUrl.searchParams.get('cursor');
  const rows = await query(
    `SELECT u.id, u.handle, u.email, u.status, u.role, u.privacy_mode, u.created_at, w.address AS wallet,
            (SELECT count(*) FROM fills f WHERE f.user_id=u.id) AS trades
       FROM users u LEFT JOIN wallets w ON w.user_id=u.id AND w.chain_id='solana' AND w.type='embedded'
      WHERE ($1 = '' OR lower(u.handle) LIKE $1||'%' OR lower(u.email) LIKE $1||'%' OR w.address = $2 OR u.id::text = $2)
        AND ($3::timestamptz IS NULL OR u.created_at < $3::timestamptz)
      ORDER BY u.created_at DESC LIMIT 50`,
    [q, req.nextUrl.searchParams.get('q')?.trim() ?? '', cursor]);
  return json({ items: rows, nextCursor: rows.length === 50 ? rows[49].created_at : null });
});
