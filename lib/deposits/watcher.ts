import { notify } from '@/lib/notify';
import { PublicKey } from '@solana/web3.js';
import { one, query, tx } from '@/lib/db';
import { connection } from '@/lib/solana/connection';
import { DEPOSIT_ASSETS } from '@/lib/solana/constants';
import { lamportDelta } from '@/lib/orders/track';

/**
 * Deposit Watcher: detect incoming transfers on each user's wallet, show Pending with confirmation progress,
 * flip to Completed at `finalized` commitment, write the shadow ledger and notify.
 * Poll-based for the MVP (worker, every ~10s). Swap to Helius webhooks/gRPC later without touching callers.
 * Unsupported tokens are recorded as "Unsupported asset" (never silently hidden).
 */
const SUPPORTED_BY_MINT = new Map<string, keyof typeof DEPOSIT_ASSETS>(
  (Object.entries(DEPOSIT_ASSETS) as [keyof typeof DEPOSIT_ASSETS, { mint: string }][])
    .filter(([k]) => k !== 'SOL').map(([k, v]) => [v.mint, k]),
);

interface W { id: string; user_id: string; address: string }

export async function scanWallet(w: W): Promise<number> {
  const conn = connection();
  const cur = await one<{ last_signature: string | null }>('SELECT last_signature FROM wallet_scan_cursors WHERE wallet_id=$1', [w.id]);
  const sigs = await conn.getSignaturesForAddress(new PublicKey(w.address), { limit: 25, ...(cur?.last_signature ? { until: cur.last_signature } : {}) }, 'confirmed');
  if (sigs.length === 0) return 0;
  let found = 0;
  // A wallet's first scan has no cursor, so it would see the address's whole past and report old transfers as new deposits.
  // Only count activity from after Zyva started watching this wallet (a minute of slack for clock differences).
  const w0 = await one<{ created_at: Date }>('SELECT created_at FROM wallets WHERE id=$1', [w.id]);
  const since = w0?.created_at ? Math.floor(new Date(w0.created_at).getTime() / 1000) - 60 : 0;

  for (const s of [...sigs].reverse()) {
    if (s.err) continue;
    if (!cur?.last_signature && s.blockTime && s.blockTime < since) continue;
    const ours = await one(
      `SELECT 1 FROM orders WHERE tx_hash=$1 UNION ALL SELECT 1 FROM withdrawals WHERE tx_hash=$1 LIMIT 1`, [s.signature]);
    if (ours) continue;
    const t = await conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
    if (!t?.meta) continue;
    const keys = (t.transaction.message as any).getAccountKeys({ accountKeysFromLookups: t.meta.loadedAddresses });
    const idx = (keys.staticAccountKeys as PublicKey[]).findIndex((k) => k.toBase58() === w.address);
    const incoming: { asset: string; supported: boolean; amount: bigint }[] = [];

    if (idx >= 0) {
      const d = lamportDelta(t.meta, idx);
      if (d > 0n) incoming.push({ asset: 'SOL', supported: true, amount: d });
    }
    const mints = new Set<string>([...(t.meta.preTokenBalances ?? []), ...(t.meta.postTokenBalances ?? [])]
      .filter((b: any) => b.owner === w.address).map((b: any) => b.mint));
    for (const mint of mints) {
      const sum = (l: any[] | null | undefined) => (l ?? []).filter((b) => b.owner === w.address && b.mint === mint)
        .reduce<bigint>((a, b) => a + BigInt(b.uiTokenAmount.amount), 0n);
      const d = sum(t.meta.postTokenBalances) - sum(t.meta.preTokenBalances);
      if (d > 0n) {
        const name = SUPPORTED_BY_MINT.get(mint);
        incoming.push({ asset: name ?? mint, supported: Boolean(name), amount: d });
      }
    }
    for (const i of incoming) {
      const r = await query(
        `INSERT INTO deposits (user_id, wallet_id, tx_hash, asset, supported, amount, status)
         VALUES ($1,$2,$3,$4,$5,$6,'pending') ON CONFLICT (tx_hash, wallet_id, asset) DO NOTHING RETURNING id`,
        [w.user_id, w.id, s.signature, i.asset, i.supported, i.amount.toString()]);
      if (r.length) found++;
    }
  }
  await query(
    `INSERT INTO wallet_scan_cursors (wallet_id, last_signature) VALUES ($1,$2)
     ON CONFLICT (wallet_id) DO UPDATE SET last_signature=$2, scanned_at=now()`, [w.id, sigs[0].signature]);
  return found;
}

/** Promote pending deposits that reached `finalized`. */
export async function completeDeposits(): Promise<number> {
  const pend = await query<any>(`SELECT d.* FROM deposits d WHERE d.status='pending' ORDER BY created_at LIMIT 100`);
  if (pend.length === 0) return 0;
  const sts = (await connection().getSignatureStatuses([...new Set(pend.map((p) => p.tx_hash))], { searchTransactionHistory: true })).value;
  const finalized = new Set<string>();
  [...new Set(pend.map((p) => p.tx_hash as string))].forEach((h, i) => { if (sts[i]?.confirmationStatus === 'finalized') finalized.add(h); });
  let n = 0;
  for (const d of pend.filter((p) => finalized.has(p.tx_hash))) {
    await tx(async (c) => {
      const upd = await c.query(`UPDATE deposits SET status='completed', completed_at=now() WHERE id=$1 AND status='pending' RETURNING id`, [d.id]);
      if (!upd.rowCount) return;
      await c.query(`INSERT INTO ledger_entries (user_id,wallet_id,type,asset,amount,tx_hash,ref_id) VALUES ($1,$2,'deposit',$3,$4,$5,$6)`,
        [d.user_id, d.wallet_id, d.asset, d.amount, d.tx_hash, d.id]);
      await notify(c, d.user_id, 'deposit.completed', { asset: d.asset, amount: d.amount, supported: d.supported, txHash: d.tx_hash });
      n++;
    });
  }
  return n;
}

export async function scanAllWallets(): Promise<number> {
  const ws = await query<W>(`SELECT id, user_id, address FROM wallets WHERE chain_id='solana' AND type='embedded' ORDER BY id`);
  let n = 0;
  for (const w of ws) n += await scanWallet(w).catch((e) => { console.error('[deposits] scan failed', w.address, e?.message); return 0; });
  return n;
}
