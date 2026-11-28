import { z } from 'zod';
import { forgetUser } from '@/lib/api/http';
import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { ZyvaError } from '@/types';

export const GET = adminRoute<{ id: string }>('support', async ({ params }) => {
  const u = await one(
    `SELECT u.*, w.address AS wallet FROM users u LEFT JOIN wallets w ON w.user_id=u.id AND w.chain_id='solana' AND w.type='embedded' WHERE u.id::text=$1 OR lower(u.handle)=lower($1) LIMIT 1`, [params.id]);   // the page can open a user by id or by the @handle shown in any list
  if (!u) throw new ZyvaError('NOT_FOUND', 'User not found', 404);
  delete (u as any).privy_did;
  const uid = (u as any).id as string;
  const [orders, withdrawals, deposits, stats, swaps, perps, referral, invitedBy] = await Promise.all([
    query(`SELECT id, side, status, tx_hash, error_code, created_at FROM orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`, [uid]),
    query(`SELECT id, asset, amount, to_address, status, usd_value, created_at FROM withdrawals WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10`, [uid]),
    query(`SELECT id, asset, amount, status, supported, tx_hash, created_at FROM deposits WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10`, [uid]),
    one(`SELECT COALESCE(sum(gross_usd),0) AS volume, COALESCE(sum(fee_usd),0) AS fees, count(*) AS trades FROM fills WHERE user_id=$1`, [uid]),
    query(`SELECT engine, from_chain, usd_value, status, created_at FROM swaps WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10`, [uid]).catch(() => []),
    query(`SELECT kind, coin, is_buy, notional_usd, status, created_at FROM perp_events WHERE user_id=$1 AND kind IN ('open','close','withdraw') ORDER BY created_at DESC LIMIT 10`, [uid]),
    one(`SELECT (SELECT count(*)::int FROM users WHERE referred_by=$1) AS invited,
                COALESCE((SELECT sum(amount_usd) FROM referral_commissions WHERE referrer_id=$1 AND status='accrued'),0) AS owed,
                COALESCE((SELECT sum(amount_usd) FROM referral_commissions WHERE referrer_id=$1 AND status='paid'),0) AS paid`, [uid]),
    one(`SELECT r.handle FROM users r WHERE r.id = (SELECT referred_by FROM users WHERE id=$1)`, [uid]),
  ]);
  return json({ user: u, orders, withdrawals, deposits, stats, swaps, perps, referral, invitedBy: invitedBy?.handle ?? null });
});

const Patch = z.object({
  status: z.enum(['active', 'suspended']).optional(),
  role: z.enum(['user', 'support', 'admin']).optional(),
  reason: z.string().min(3).max(300),
});

/** Suspend / reinstate (support+admin); role changes are admin only. Every change is audited with a reason. */
export const PATCH = adminRoute<{ id: string }>('support', async ({ req, user, params }) => {
  const b = Patch.parse(await req.json());
  if (b.role !== undefined && user.role !== 'admin') throw new ZyvaError('FORBIDDEN', 'Only admins can change roles', 403);
  if (params.id === user.id) throw new ZyvaError('INVALID', 'You cannot change your own account here', 422);
  const target = await one<{ role: string }>('SELECT role FROM users WHERE id=$1', [params.id]);
  if (!target) throw new ZyvaError('NOT_FOUND', 'User not found', 404);
  if (target.role === 'admin' && user.role !== 'admin') throw new ZyvaError('FORBIDDEN', 'Cannot modify an admin', 403);
  await query(
    `UPDATE users SET status=COALESCE($2,status), role=COALESCE($3,role),
       suspended_reason = CASE WHEN $2 = 'suspended' THEN $4 WHEN $2 = 'active' THEN NULL ELSE suspended_reason END WHERE id=$1`,
    [params.id, b.status ?? null, b.role ?? null, b.reason]);
  if (b.status === 'suspended') await query('UPDATE refresh_tokens SET revoked=TRUE WHERE user_id=$1', [params.id]);
  forgetUser(params.id);   // takes effect at once on this server instead of after the short user cache
  await audit(user.id, 'user.update', 'user', params.id, b);
  return json({ ok: true });
});
