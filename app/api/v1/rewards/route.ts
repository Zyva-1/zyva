import { route, json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { env } from '@/lib/env';

/** Invite link + referral stats. Earnings are a share of Zyva's fee on invited users' trades, paid out by Zyva staff. */
export const GET = route({}, async ({ user }) => {
  const me = await one<{ referral_code: string }>('SELECT referral_code FROM users WHERE id=$1', [user.id]);
  const stats = await one(
    `SELECT count(*)::int AS invited,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM fills f WHERE f.user_id = u.id))::int AS traded
       FROM users u WHERE u.referred_by = $1`, [user.id]);
  const recent = await query('SELECT handle, created_at FROM users WHERE referred_by=$1 ORDER BY created_at DESC LIMIT 20', [user.id]);
  const earn = await one(
    `SELECT COALESCE(sum(amount_usd) FILTER (WHERE status IN ('accrued','processing')),0) AS pending,
            COALESCE(sum(amount_usd) FILTER (WHERE status='paid'),0) AS paid FROM referral_commissions WHERE referrer_id=$1`, [user.id]);
  const payouts = await query(`SELECT amount_usd, tx_hash, finished_at FROM referral_payouts WHERE referrer_id=$1 AND status='sent' ORDER BY finished_at DESC LIMIT 10`, [user.id]);
  return json({ code: me?.referral_code, link: `${env.appUrl}/login?ref=${me?.referral_code}`, ...stats, recent,
    earnings: { pending: Number(earn?.pending ?? 0), paid: Number(earn?.paid ?? 0), ratePct: env.referralRateBps / 100, months: env.referralMonths }, payouts });
});
