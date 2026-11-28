import { thorStatus } from '@/lib/chains/thor';
import { notify } from '../lib/notify';
import { query, tx } from '../lib/db';
import { connection } from '../lib/solana/connection';
import { chainTxStatus } from '../lib/chains/status';
import { swapStatus } from '../lib/chains/swap';

/** Confirm submitted withdrawals, write the ledger once confirmed, expire the ones whose blockhash died. */
export async function trackWithdrawals() {
  const rows = await query<any>(`SELECT * FROM withdrawals WHERE status='submitted' AND tx_hash IS NOT NULL AND chain_id='solana' LIMIT 100`);
  if (!rows.length) return;
  const conn = connection();
  const sts = (await conn.getSignatureStatuses(rows.map((r) => r.tx_hash), { searchTransactionHistory: true })).value;
  const height = await conn.getBlockHeight('confirmed');
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], st = sts[i];
    if (st?.err) { await query(`UPDATE withdrawals SET status='failed' WHERE id=$1`, [r.id]); continue; }
    if (st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) {
      await tx(async (c) => {
        const u = await c.query(`UPDATE withdrawals SET status='confirmed' WHERE id=$1 AND status='submitted' RETURNING id`, [r.id]);
        if (!u.rowCount) return;
        await c.query(`INSERT INTO ledger_entries (user_id,wallet_id,type,asset,amount,tx_hash,ref_id) VALUES ($1,$2,'withdrawal',$3,$4,$5,$6)`,
          [r.user_id, r.wallet_id, r.asset, `-${r.amount}`, r.tx_hash, r.id]);
        await notify(c, r.user_id, 'withdrawal.confirmed', { asset: r.asset, amount: r.amount, txHash: r.tx_hash });
      });
    } else if (!st && r.last_valid_block_height && height > BigInt(r.last_valid_block_height)) {
      await query(`UPDATE withdrawals SET status='failed' WHERE id=$1`, [r.id]);
    }
  }
}

/** Same job for the other chains: ask each chain whether the transaction landed. */
export async function trackChainWithdrawals() {
  const rows = await query<any>(`SELECT * FROM withdrawals WHERE status='submitted' AND tx_hash IS NOT NULL AND chain_id <> 'solana' AND COALESCE(tx_request->>'bridge','') <> 'true' LIMIT 100`);
  await trackBridgeWithdrawals();
  for (const r of rows) {
    let st: 'confirmed' | 'failed' | 'pending' = 'pending';
    try { st = await chainTxStatus(r.chain_id, r.tx_hash); } catch { continue; }
    if (st === 'pending') { if (r.chain_id !== 'ton' && Date.now() - new Date(r.created_at).getTime() > 6 * 3600_000) await query(`UPDATE withdrawals SET status='failed' WHERE id=$1 AND status='submitted'`, [r.id]); continue; }
    if (st === 'failed') { await query(`UPDATE withdrawals SET status='failed' WHERE id=$1`, [r.id]); continue; }
    await tx(async (c) => {
      const u = await c.query(`UPDATE withdrawals SET status='confirmed' WHERE id=$1 AND status='submitted' RETURNING id`, [r.id]);
      if (!u.rowCount) return;
      await c.query(`INSERT INTO ledger_entries (user_id,wallet_id,type,asset,amount,tx_hash,ref_id) VALUES ($1,$2,'withdrawal',$3,$4,$5,$6)`,
        [r.user_id, r.wallet_id, `${r.asset}:${r.chain_id}`, `-${r.amount}`, r.tx_hash, r.id]);
      await notify(c, r.user_id, 'withdrawal.confirmed', { asset: r.asset, amount: r.amount, txHash: r.tx_hash, chain: r.chain_id });
    });
  }
}

/** Swaps routed through LI.FI: ask it whether each one finished (it follows cross-chain swaps to the other side). */
export async function trackSwaps() {
  // A quote the user never signed is not a swap: remove it instead of leaving a fake 'failed' entry in anyone's history.
  await query(`DELETE FROM swaps WHERE status='pending' AND tx_hash IS NULL AND engine='thorchain' AND created_at < now() - interval '30 minutes'`);
  const rows = await query<any>(`SELECT * FROM swaps WHERE status='submitted' AND tx_hash IS NOT NULL ORDER BY created_at LIMIT 50`);
  for (const r of rows) {
    const st = r.engine === 'thorchain' ? await thorStatus(r.tx_hash) : await swapStatus(r.from_chain, r.to_chain, r.tx_hash);
    if (st === 'pending') { if (Date.now() - new Date(r.created_at).getTime() > 24 * 3600_000) await query(`UPDATE swaps SET status='failed' WHERE id=$1`, [r.id]); continue; }
    await tx(async (c) => {
      const u = await c.query(`UPDATE swaps SET status=$2 WHERE id=$1 AND status='submitted' RETURNING id`, [r.id, st]);
      if (!u.rowCount) return;
      await notify(c, r.user_id, st === 'confirmed' ? 'swap.confirmed' : 'swap.failed', { from: r.from_symbol, to: r.to_symbol, txHash: r.tx_hash });
    });
  }
}

/** Withdrawals that leave the Solana wallet and arrive on another network: LI.FI follows them to the other side, so "confirmed" means delivered. */
async function trackBridgeWithdrawals() {
  const rows = await query<any>(`SELECT * FROM withdrawals WHERE status='submitted' AND tx_hash IS NOT NULL AND tx_request->>'bridge'='true' LIMIT 50`);
  for (const r of rows) {
    const st = await swapStatus('solana', r.chain_id, r.tx_hash);
    if (st === 'pending') { if (Date.now() - new Date(r.created_at).getTime() > 24 * 3600_000) await query(`UPDATE withdrawals SET status='failed' WHERE id=$1 AND status='submitted'`, [r.id]); continue; }
    if (st === 'failed') { await query(`UPDATE withdrawals SET status='failed' WHERE id=$1`, [r.id]); continue; }
    await tx(async (c) => {
      const u = await c.query(`UPDATE withdrawals SET status='confirmed' WHERE id=$1 AND status='submitted' RETURNING id`, [r.id]);
      if (!u.rowCount) return;
      await c.query(`INSERT INTO ledger_entries (user_id,wallet_id,type,asset,amount,tx_hash,ref_id) VALUES ($1,$2,'withdrawal',$3,$4,$5,$6)`, [r.user_id, r.wallet_id, r.asset, `-${r.amount}`, r.tx_hash, r.id]);
      await notify(c, r.user_id, 'withdrawal.confirmed', { asset: r.asset, amount: r.amount, txHash: r.tx_hash, chain: r.chain_id });
    });
  }
}
