import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { one, query, tx } from '@/lib/db';
import { env } from '@/lib/env';
import { privy, signSolanaTransaction } from '@/lib/privy/server';
import { connection } from '@/lib/solana/connection';
import { USDC_MINT } from '@/lib/solana/constants';
import { buildWithdrawalTx } from '@/lib/wallet/withdraw';
import { ZyvaError } from '@/types';

/**
 * Referral commissions. When someone invited by a user trades, the inviter earns a share (default 20%) of the fee Zyva earned on that
 * trade, for a limited time after the invited person joined (default 12 months). Earnings pile up as "accrued" and an admin releases them.
 * Commissions come from recorded fills only (fee_usd), one row per fill, so running accrual twice never double counts.
 */

/** Turn new fills from invited users into commission rows. Safe to run often. Returns how many were added. */
export async function accrueCommissions(): Promise<number> {
  const rate = env.referralRateBps;
  if (rate <= 0) return 0;
  const rows = await query(
    `INSERT INTO referral_commissions (fill_id, referrer_id, referred_id, fee_usd, rate_bps, amount_usd)
     SELECT f.id, u.referred_by, u.id, f.fee_usd, $1::int, round(f.fee_usd * $1::int / 10000.0, 8)
       FROM fills f JOIN users u ON u.id = f.user_id
      WHERE u.referred_by IS NOT NULL AND u.referred_by <> u.id AND f.fee_usd > 0
        AND f.block_time < u.created_at + make_interval(months => $2::int)
        AND NOT EXISTS (SELECT 1 FROM referral_commissions c WHERE c.fill_id = f.id)
     ON CONFLICT (fill_id) DO NOTHING RETURNING id`,
    [rate, env.referralMonths]);
  return rows.length;
}

export const payoutWallet = () => one<{ privy_wallet_id: string; address: string }>('SELECT privy_wallet_id, address FROM payout_wallet WHERE id');

/** One-time: create the wallet payouts are sent from. Privy holds its keys. */
export async function createPayoutWallet() {
  if (await payoutWallet()) throw new ZyvaError('EXISTS', 'The payout wallet already exists', 409);
  const w: any = await (privy().walletApi as any).createWallet({ chainType: 'solana' });
  await query('INSERT INTO payout_wallet (privy_wallet_id, address) VALUES ($1,$2) ON CONFLICT DO NOTHING', [w.id, w.address]);
  return { address: w.address as string };
}

export async function payoutWalletBalance(address: string) {
  const conn = connection();
  const owner = new PublicKey(address);
  const [lamports, tokens] = await Promise.all([
    conn.getBalance(owner),
    conn.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(USDC_MINT) }),
  ]);
  const usdc = tokens.value.reduce((a, t: any) => a + Number(t.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
  return { sol: Number(lamports) / 1e9, usdc };
}

/** Everyone who has earned something, with what is owed, what was paid and how many people they invited. */
export async function referrerSummary(search = '') {
  return query(
    `SELECT u.id, u.handle, u.email, w.address AS wallet,
            (SELECT count(*)::int FROM users x WHERE x.referred_by = u.id) AS invited,
            (SELECT count(DISTINCT c2.referred_id)::int FROM referral_commissions c2 WHERE c2.referrer_id = u.id) AS traders,
            COALESCE(sum(c.amount_usd) FILTER (WHERE c.status = 'accrued'), 0) AS owed,
            COALESCE(sum(c.amount_usd) FILTER (WHERE c.status = 'processing'), 0) AS processing,
            COALESCE(sum(c.amount_usd) FILTER (WHERE c.status = 'paid'), 0) AS paid,
            COALESCE(sum(c.fee_usd), 0) AS fees_generated
       FROM users u
       LEFT JOIN referral_commissions c ON c.referrer_id = u.id
       LEFT JOIN wallets w ON w.user_id = u.id AND w.chain_id = 'solana' AND w.type = 'embedded'
      WHERE (EXISTS (SELECT 1 FROM users x WHERE x.referred_by = u.id))
        AND ($1 = '' OR u.handle ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%')
      GROUP BY u.id, w.address
      ORDER BY owed DESC, paid DESC LIMIT 200`, [search]);
}

/**
 * Pay one referrer everything accrued, in USDC, from the payout wallet to their own Zyva wallet.
 * The commissions are locked to the payout first, so a double click can't pay twice. If sending fails they go back to "accrued".
 */
export async function releaseToReferrer(referrerId: string, adminId: string) {
  const pw = await payoutWallet();
  if (!pw) throw new ZyvaError('NO_PAYOUT_WALLET', 'Create the payout wallet first', 409);
  const dest = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [referrerId]);
  if (!dest) throw new ZyvaError('NO_WALLET', 'That user has no wallet to pay', 409);

  const locked = await tx(async (c) => {
    const rows = (await c.query(`SELECT id, amount_usd FROM referral_commissions WHERE referrer_id=$1 AND status='accrued' FOR UPDATE`, [referrerId])).rows;
    // Whole micro-dollars only: USDC has 6 decimals.
    const micro = rows.reduce((a: bigint, r: any) => a + BigInt(Math.floor(Number(r.amount_usd) * 1e6)), 0n);
    if (Number(micro) / 1e6 < env.referralMinPayoutUsd) throw new ZyvaError('BELOW_MINIMUM', `Needs at least $${env.referralMinPayoutUsd} owed before it can be paid`, 409);
    const p = (await c.query(
      `INSERT INTO referral_payouts (referrer_id, amount_usd, to_address, admin_id) VALUES ($1,$2,$3,$4) RETURNING id`,
      [referrerId, (Number(micro) / 1e6).toFixed(6), dest.address, adminId])).rows[0];
    await c.query(`UPDATE referral_commissions SET status='processing', payout_id=$2 WHERE id = ANY($1::uuid[])`, [rows.map((r: any) => r.id), p.id]);
    return { payoutId: p.id as string, micro };
  });

  const fail = async (msg: string) => {
    await query(`UPDATE referral_payouts SET status='failed', error=$2, finished_at=now() WHERE id=$1`, [locked.payoutId, msg.slice(0, 300)]);
    await query(`UPDATE referral_commissions SET status='accrued', payout_id=NULL WHERE payout_id=$1`, [locked.payoutId]);
  };
  try {
    const bal = await payoutWalletBalance(pw.address);
    if (bal.usdc * 1e6 < Number(locked.micro)) throw new ZyvaError('PAYOUT_WALLET_LOW', `The payout wallet holds $${bal.usdc.toFixed(2)} USDC, which is not enough. Top it up and try again.`, 409);
    if (bal.sol < 0.003) throw new ZyvaError('PAYOUT_WALLET_NO_GAS', 'The payout wallet needs about 0.003 SOL to pay network fees. Top it up and try again.', 409);
    const { tx: unsigned } = await buildWithdrawalTx('USDC', pw.address, dest.address, locked.micro);
    const signed = await signSolanaTransaction(pw.privy_wallet_id, unsigned as VersionedTransaction);
    const conn = connection();
    const sig = await conn.sendRawTransaction(signed.serialize(), { skipPreflight: false, maxRetries: 3 });
    // Record the signature straight away: from here on the money may move, so the payout must never go back to "owed".
    await query(`UPDATE referral_payouts SET tx_hash=$2 WHERE id=$1`, [locked.payoutId, sig]);
    const lv = await conn.getLatestBlockhash('confirmed');
    const res = await conn.confirmTransaction({ signature: sig, ...lv }, 'confirmed');
    if (res.value.err) throw new Error('The transfer failed on-chain');
    await query(`UPDATE referral_payouts SET status='sent', finished_at=now() WHERE id=$1`, [locked.payoutId]);
    await query(`UPDATE referral_commissions SET status='paid' WHERE payout_id=$1`, [locked.payoutId]);
    await query(`INSERT INTO notifications (user_id, kind, payload) VALUES ($1,'referral.paid',$2)`, [referrerId, JSON.stringify({ amountUsd: Number(locked.micro) / 1e6, tx: sig })]);
    return { payoutId: locked.payoutId, amountUsd: Number(locked.micro) / 1e6, tx: sig };
  } catch (e: any) {
    const sent = await one<{ tx_hash: string | null }>('SELECT tx_hash FROM referral_payouts WHERE id=$1', [locked.payoutId]);
    if (sent?.tx_hash) {
      // The transaction was sent but we could not confirm it. Leave it "processing" for an admin to check rather than risk paying twice.
      await query(`UPDATE referral_payouts SET error=$2 WHERE id=$1`, [locked.payoutId, `Sent but not confirmed: ${String(e?.message ?? e).slice(0, 200)}`]);
      throw new ZyvaError('PAYOUT_UNCONFIRMED', `Sent (${sent.tx_hash.slice(0, 8)}…) but not confirmed yet. Check it on the explorer; do not pay again.`, 202);
    }
    await fail(String(e?.message ?? e));
    throw e;
  }
}
