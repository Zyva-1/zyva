import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { createPayoutWallet } from '@/lib/referrals';

/** One-time: create the wallet referral payouts are sent from. Admin only. */
export const POST = adminRoute('admin', async ({ user }) => {
  const w = await createPayoutWallet();
  await audit(user.id, 'referral.wallet_created', null, null, w);
  return json({ ok: true, ...w });
});
