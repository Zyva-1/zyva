import { z } from 'zod';
import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { ZyvaError } from '@/types';
import { accrueCommissions, releaseToReferrer } from '@/lib/referrals';

const Body = z.object({ referrerId: z.string().uuid() });

/** Pay one referrer everything they are owed. Admin only; every release is audited. */
export const POST = adminRoute('admin', async ({ req, user }) => {
  const { referrerId } = Body.parse(await req.json());
  await accrueCommissions();           // include trades from the last few seconds
  try {
    const r = await releaseToReferrer(referrerId, user.id);
    await audit(user.id, 'referral.release', 'user', referrerId, r);
    return json({ ok: true, ...r });
  } catch (e) {
    await audit(user.id, 'referral.release_failed', 'user', referrerId, { error: String((e as any)?.message ?? e) });
    if (e instanceof ZyvaError) throw e;
    throw new ZyvaError('PAYOUT_FAILED', `Payout failed: ${String((e as any)?.message ?? e).slice(0, 160)}`, 502);
  }
});
