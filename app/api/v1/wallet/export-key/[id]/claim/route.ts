import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { kv } from '@/lib/redis';
import { ZyvaError } from '@/types';

/**
 * Releases the one-time right to open Privy's export window. Zyva never sees the key: the browser then calls Privy's exportWallet,
 * which shows the key inside Privy's isolated frame. Needs step-up again, a finished hold and an unexpired request. Single use.
 */
export const POST = route<{ id: string }>({ ratePerSec: 1, name: 'export-key-claim' }, async ({ user, params }) => {
  if (!(await kv().get(`stepup:${user.id}`))) throw new ZyvaError('STEP_UP_REQUIRED', 'Verify with 2FA to continue', 401);
  const r = await one<any>(
    `UPDATE key_export_requests SET status='used', used_at=now()
      WHERE id=$1 AND user_id=$2 AND status='pending' AND ready_at <= now() AND expires_at > now() RETURNING id`, [params.id, user.id]);
  if (!r) throw new ZyvaError('EXPORT_NOT_READY', 'This export is not ready, has expired, or was already used', 409);
  return json({ ok: true });
});
