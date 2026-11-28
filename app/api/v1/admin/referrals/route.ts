import { adminRoute } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { env } from '@/lib/env';
import { payoutWallet, payoutWalletBalance, referrerSummary } from '@/lib/referrals';

/** Referral overview for admins. ?referrer=<id> returns that person's invited users, commissions and payouts. */
export const GET = adminRoute('support', async ({ req }) => {
  const sp = new URL(req.url).searchParams;
  const rid = sp.get('referrer');
  if (rid) {
    const [invited, payouts, total] = await Promise.all([
      query(`SELECT u.id, u.handle, u.created_at,
                    COALESCE(sum(c.fee_usd),0) AS fees, COALESCE(sum(c.amount_usd),0) AS earned, count(c.id)::int AS fills,
                    (SELECT COALESCE(sum(gross_usd),0) FROM fills f WHERE f.user_id = u.id) AS volume
               FROM users u LEFT JOIN referral_commissions c ON c.referred_id = u.id AND c.referrer_id = $1
              WHERE u.referred_by = $1 GROUP BY u.id ORDER BY earned DESC, u.created_at DESC LIMIT 200`, [rid]),
      query(`SELECT id, amount_usd, asset, to_address, tx_hash, status, error, created_at, finished_at FROM referral_payouts WHERE referrer_id=$1 ORDER BY created_at DESC LIMIT 50`, [rid]),
      one(`SELECT COALESCE(sum(amount_usd) FILTER (WHERE status='accrued'),0) AS owed, COALESCE(sum(amount_usd) FILTER (WHERE status='paid'),0) AS paid FROM referral_commissions WHERE referrer_id=$1`, [rid]),
    ]);
    return json({ invited, payouts, total });
  }
  const [referrers, totals, pw] = await Promise.all([
    referrerSummary(sp.get('q') ?? ''),
    one(`SELECT COALESCE(sum(amount_usd) FILTER (WHERE status='accrued'),0) AS owed,
                COALESCE(sum(amount_usd) FILTER (WHERE status='processing'),0) AS processing,
                COALESCE(sum(amount_usd) FILTER (WHERE status='paid'),0) AS paid,
                COALESCE(sum(fee_usd),0) AS fees_generated,
                (SELECT count(*)::int FROM users WHERE referred_by IS NOT NULL) AS invited_users FROM referral_commissions`),
    payoutWallet(),
  ]);
  let wallet: any = { created: false };
  if (pw) wallet = { created: true, address: pw.address, ...(await payoutWalletBalance(pw.address).catch(() => ({ error: 'Could not read the balance right now' }))) };
  return json({ settings: { ratePct: env.referralRateBps / 100, months: env.referralMonths, minPayoutUsd: env.referralMinPayoutUsd }, totals, referrers, wallet });
});
