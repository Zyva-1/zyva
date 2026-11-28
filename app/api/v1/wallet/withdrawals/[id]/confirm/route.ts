import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { kv } from '@/lib/redis';
import { assertFeatureOn } from '@/lib/killswitch';
import { EVM_EXPLORER, isEvmChain, verifyEvmTransfer, type EvmTxRequest } from '@/lib/chains/evm';
import { ZyvaError } from '@/types';

const Body = z.object({ txHash: z.string().min(10).max(200) });

/** For chains where the client signs and sends itself (EVM): the client reports the hash, we check on chain that it is exactly this withdrawal. */
export const POST = route<{ id: string }>({ ratePerSec: 2, name: 'withdrawal-confirm' }, async ({ req, user, params }) => {
  const { txHash } = Body.parse(await req.json());
  await assertFeatureOn('withdrawals');
  if (!(await kv().get(`stepup:${user.id}`))) throw new ZyvaError('STEP_UP_REQUIRED', 'Verify with 2FA to continue', 401);
  const w = await one<any>(`SELECT w.*, wl.address AS from_address FROM withdrawals w JOIN wallets wl ON wl.id=w.wallet_id WHERE w.id=$1 AND w.user_id=$2`, [params.id, user.id]);
  if (!w) throw new ZyvaError('NOT_FOUND', 'Withdrawal not found', 404);
  if (w.status !== 'pending' || !w.tx_request) throw new ZyvaError('INVALID_STATE', 'Withdrawal is not waiting for a transaction', 409);
  if (!isEvmChain(w.chain_id)) throw new ZyvaError('INVALID_STATE', 'Use the broadcast step for this network', 409);
  await verifyEvmTransfer(w.chain_id, txHash, { from: w.from_address, req: w.tx_request as EvmTxRequest });
  const claimed = await one(`UPDATE withdrawals SET status='submitted', tx_hash=$2 WHERE id=$1 AND status='pending' RETURNING id`, [w.id, txHash]);
  if (!claimed) throw new ZyvaError('INVALID_STATE', 'Already submitted', 409);
  await one(`INSERT INTO known_withdrawal_addresses (user_id, address) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1`, [user.id, w.to_address]);
  return json({ id: w.id, status: 'submitted', txHash, explorer: (EVM_EXPLORER[w.chain_id] ?? '') + txHash });
});
