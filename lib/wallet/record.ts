import { one } from '@/lib/db';
import { holdFor, withinDailyLimit } from '@/lib/wallet/withdraw';
import { ZyvaError } from '@/types';

export interface WithdrawReq { chain: string; asset: string }
export async function finishOther(userId: string, w: { id: string; address: string }, b: WithdrawReq, to: string, amount: bigint, usd: number, decimals: number, contract: string | null, txRequest: unknown) {
  const used = await one<{ s: string | null }>(
    `SELECT COALESCE(SUM(usd_value),0) AS s FROM withdrawals WHERE user_id=$1 AND status NOT IN ('failed','cancelled') AND created_at > now() - interval '24 hours'`, [userId]);
  if (!withinDailyLimit(Number(used?.s ?? 0), usd)) throw new ZyvaError('DAILY_LIMIT', 'Daily withdrawal limit reached', 429);
  const known = await one('SELECT 1 FROM known_withdrawal_addresses WHERE user_id=$1 AND address=$2', [userId, to]);
  const hold = holdFor(Boolean(known));
  const row = await one<{ id: string }>(
    `INSERT INTO withdrawals (user_id, wallet_id, to_address, asset, amount, status, release_at, usd_value, chain_id, contract, decimals, tx_request)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
    [userId, w.id, to, b.asset, amount.toString(), hold.held ? 'held' : 'pending', hold.releaseAt, usd.toFixed(8), b.chain, contract, decimals, JSON.stringify(txRequest)]);
  if (hold.held) return { status: 202, data: { id: row!.id, status: 'held', releaseAt: hold.releaseAt!.toISOString(), message: 'First withdrawal to a new address is held for 24 hours for your security.' } };
  return { status: 201, data: { id: row!.id, status: 'pending', chain: b.chain, txRequest } };
}
