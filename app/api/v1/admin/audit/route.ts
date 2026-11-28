import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

export const GET = adminRoute('admin', async ({ req }) => {
  const cursor = req.nextUrl.searchParams.get('cursor');
  const rows = await query(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.detail, a.created_at, u.handle AS actor
       FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id
      WHERE ($1::bigint IS NULL OR a.id < $1::bigint) ORDER BY a.id DESC LIMIT 100`, [cursor]);
  return json({ items: rows, nextCursor: rows.length === 100 ? String(rows[99].id) : null });
});
