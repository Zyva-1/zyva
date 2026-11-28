import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';

/** Cancel a pending export (the "this wasn't me" button). */
export const DELETE = route<{ id: string }>({ ratePerSec: 2, name: 'export-key-cancel' }, async ({ user, params }) => {
  await query(`UPDATE key_export_requests SET status='cancelled' WHERE id=$1 AND user_id=$2 AND status='pending'`, [params.id, user.id]);
  return json({ ok: true });
});
