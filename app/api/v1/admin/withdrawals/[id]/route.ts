import { z } from 'zod';
import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';
import { notify } from '@/lib/notify';
import { ZyvaError } from '@/types';

const Body = z.object({ action: z.literal('cancel'), reason: z.string().min(3).max(300) });

/** Admin can cancel a withdrawal that has not been signed/broadcast yet (held / pending). Funds never left the user's wallet. */
export const PATCH = adminRoute<{ id: string }>('admin', async ({ req, user, params }) => {
  const b = Body.parse(await req.json());
  const rows = await query(`UPDATE withdrawals SET status='cancelled' WHERE id=$1 AND status IN ('held','pending') RETURNING user_id`, [params.id]);
  if (!rows.length) throw new ZyvaError('INVALID_STATE', 'Only held or pending withdrawals can be cancelled', 409);
  await audit(user.id, 'withdrawal.cancel', 'withdrawal', params.id, b);
  void notify(null, rows[0].user_id, 'announcement', { message: 'A withdrawal request was cancelled by Zyva support.' }).catch(() => {});
  return json({ ok: true });
});
