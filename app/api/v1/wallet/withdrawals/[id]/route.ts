import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { quoteBridge, verifyBridgeTx } from '@/lib/chains/bridge';
import { buildWithdrawalTx, type WithdrawAsset } from '@/lib/wallet/withdraw';
import { isSendableChain, replan } from '@/lib/chains/send';
import { explorerFor } from '@/lib/chains/explorers';
import { ZyvaError } from '@/types';

/** Status + (when released and unsigned) a freshly built tx for the client to sign. */
export const GET = route<{ id: string }>({}, async ({ user, params }) => {
  const w = await one<any>(
    `SELECT w.*, wl.address AS from_address FROM withdrawals w JOIN wallets wl ON wl.id=w.wallet_id WHERE w.id=$1 AND w.user_id=$2`, [params.id, user.id]);
  if (!w) throw new ZyvaError('NOT_FOUND', 'Withdrawal not found', 404);
  if (w.status === 'held' && w.release_at && new Date(w.release_at) <= new Date()) {
    await one(`UPDATE withdrawals SET status='pending' WHERE id=$1 AND status='held'`, [w.id]);
    w.status = 'pending';
  }
  let unsignedTx: string | undefined;
  const bridge = Boolean(w.tx_request?.bridge);
  if (bridge && w.status === 'pending' && !w.tx_hash) {
    // sending to another network: re-quote now (a bridge quote only lives for about a minute) and re-check it
    const q = await quoteBridge({ owner: w.from_address, toChain: w.chain_id, symbol: w.asset, amount: BigInt(w.amount), toAddress: w.to_address });
    const message = await verifyBridgeTx(q.unsignedB64, w.from_address, w.asset, BigInt(w.amount));
    await one(`UPDATE withdrawals SET message_b64=$2 WHERE id=$1`, [w.id, message]);
    unsignedTx = q.unsignedB64;
  }
  if (!bridge && w.status === 'pending' && !w.tx_hash && w.chain_id === 'solana') {
    const built = await buildWithdrawalTx(w.asset as WithdrawAsset, w.from_address, w.to_address, BigInt(w.amount), w.contract ? { mint: w.contract, decimals: w.decimals } : undefined);
    await one(`UPDATE withdrawals SET message_b64=$2, blockhash=$3, last_valid_block_height=$4 WHERE id=$1`, [w.id, built.messageB64, built.blockhash, built.lastValidBlockHeight]);
    unsignedTx = built.unsignedB64;
  }
  if (!bridge && w.status === 'pending' && !w.tx_hash && isSendableChain(w.chain_id)) {
    w.tx_request = await replan(w, w.from_address);
    await one(`UPDATE withdrawals SET tx_request=$2 WHERE id=$1`, [w.id, JSON.stringify(w.tx_request)]);
  }
  return json({ id: w.id, status: w.status, asset: w.asset, amount: w.amount, toAddress: w.to_address, releaseAt: w.release_at,
    chain: w.chain_id, txRequest: !bridge && w.status === 'pending' && !w.tx_hash && w.chain_id !== 'solana' ? w.tx_request : undefined,
    txHash: w.tx_hash, explorer: w.tx_hash ? explorerFor(w.chain_id, w.tx_hash) : null, unsignedTx });
});
