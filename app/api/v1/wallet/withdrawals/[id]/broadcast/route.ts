import { z } from 'zod';
import bs58 from 'bs58';
import { VersionedTransaction } from '@solana/web3.js';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { connection } from '@/lib/solana/connection';
import { assertFeatureOn } from '@/lib/killswitch';
import { kv } from '@/lib/redis';
import { submitSigned } from '@/lib/chains/send';
import { explorerFor } from '@/lib/chains/explorers';
import { ZyvaError } from '@/types';

const Body = z.object({ signedTx: z.string().min(100) });
const OtherBody = z.object({ signatures: z.array(z.string().min(20).max(400)).min(1).max(100), publicKey: z.string().min(20).max(200).optional() });

/**
 * The client signs the withdrawal with its own Privy wallet (user confirmation = outside the session policy).
 * We only broadcast if the signed message is EXACTLY the one we built and stored, so a tampered tx is refused.
 */
export const POST = route<{ id: string }>({ ratePerSec: 2, name: 'withdrawal-broadcast' }, async ({ req, user, params }) => {
  const raw = await req.json();
  await assertFeatureOn('withdrawals');
  if (!(await kv().get(`stepup:${user.id}`))) throw new ZyvaError('STEP_UP_REQUIRED', 'Verify with 2FA to continue', 401);
  const w = await one<any>(`SELECT * FROM withdrawals WHERE id=$1 AND user_id=$2`, [params.id, user.id]);
  if (!w) throw new ZyvaError('NOT_FOUND', 'Withdrawal not found', 404);
  if (w.chain_id !== 'solana' && !w.tx_request?.bridge) {
    const { signatures, publicKey } = OtherBody.parse(raw);
    if (w.status !== 'pending' || !w.tx_request) throw new ZyvaError('INVALID_STATE', 'Withdrawal is not ready to broadcast', 409);
    const claimedO = await one(`UPDATE withdrawals SET status='submitted' WHERE id=$1 AND status='pending' RETURNING id`, [w.id]);
    if (!claimedO) throw new ZyvaError('INVALID_STATE', 'Already submitted', 409);
    try {
      const hash = await submitSigned(w.chain_id, w.tx_request, signatures, publicKey);
      await one(`UPDATE withdrawals SET tx_hash=$2 WHERE id=$1 RETURNING id`, [w.id, hash]);
      await one(`INSERT INTO known_withdrawal_addresses (user_id, address) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1`, [user.id, w.to_address]);
      return json({ id: w.id, status: 'submitted', txHash: hash, explorer: explorerFor(w.chain_id, hash) });
    } catch (e) {
      await one(`UPDATE withdrawals SET status='pending' WHERE id=$1 AND tx_hash IS NULL RETURNING id`, [w.id]); // nothing was sent: let them try again
      throw e;
    }
  }
  const { signedTx } = Body.parse(raw);
  if (w.status !== 'pending' || !w.message_b64) throw new ZyvaError('INVALID_STATE', 'Withdrawal is not ready to broadcast', 409);

  const tx = VersionedTransaction.deserialize(Buffer.from(signedTx, 'base64'));
  if (Buffer.from(tx.message.serialize()).toString('base64') !== w.message_b64) {
    throw new ZyvaError('TX_MISMATCH', 'Signed transaction does not match this withdrawal', 422);
  }
  const sig = bs58.encode(tx.signatures[0]);
  // claim before sending so a double-click cannot broadcast twice
  const claimed = await one(`UPDATE withdrawals SET status='submitted', tx_hash=$2 WHERE id=$1 AND status='pending' RETURNING id`, [w.id, sig]);
  if (!claimed) throw new ZyvaError('INVALID_STATE', 'Already submitted', 409);
  try {
    await connection().sendRawTransaction(tx.serialize(), { skipPreflight: false, maxRetries: 3 });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    if (/simulation failed|blockhash not found|block height exceeded/i.test(msg)) {
      // the network refused it before sending, so nothing left the wallet: free the row so a fresh attempt can be made
      await one(`UPDATE withdrawals SET status='pending', tx_hash=NULL WHERE id=$1 AND status='submitted'`, [w.id]);
      throw new ZyvaError('TX_EXPIRED', 'The confirmation took too long and expired. Nothing was sent: press Withdraw again.', 409);
    }
    throw e;
  }
  await one(`INSERT INTO known_withdrawal_addresses (user_id, address) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1`, [user.id, w.to_address]);
  return json({ id: w.id, status: 'submitted', txHash: sig, explorer: `https://solscan.io/tx/${sig}` });
});
