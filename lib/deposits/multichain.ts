import { query } from '@/lib/db';
import { notify } from '@/lib/notify';
import { loadBalances, type Holding } from '@/lib/chains/balances';

/**
 * Deposit detection for every chain except Solana. Instead of reading each chain's transaction history (a different
 * API per chain), we remember the last balance seen per wallet and coin and notify when it goes up.
 * The first time a wallet is seen we only record a baseline, so funds that were already there never raise a fake alert.
 */
export interface Incoming { symbol: string; amount: number; usd: number }

/** Pure: compare the last known balances with the current ones. */
export function diffBalances(prev: Map<string, number> | null, cur: Pick<Holding, 'symbol' | 'amount' | 'usd'>[]): { incoming: Incoming[]; next: Map<string, number> } {
  const next = new Map<string, number>(prev ?? []);
  const incoming: Incoming[] = [];
  for (const h of cur) {
    // A wallet we have never seen is only baselined. On a known wallet, a coin that was not listed before counts as coming from zero
    // (some chains only list coins you hold, so the first deposit of a coin appears as a brand-new row).
    const before = prev === null ? undefined : prev.get(h.symbol) ?? 0;
    next.set(h.symbol, h.amount);
    if (before === undefined) continue;
    const delta = h.amount - before;
    const unit = h.amount > 0 ? h.usd / h.amount : 0;
    // ignore rounding noise and dust worth under a cent (when we can price it)
    if (delta > 1e-9 && (unit === 0 || delta * unit >= 0.01)) incoming.push({ symbol: h.symbol, amount: delta, usd: delta * unit });
  }
  return { incoming, next };
}

interface W { id: string; user_id: string; chain_id: string; address: string }

export async function scanOtherChains(): Promise<number> {
  const ws = await query<W>(`SELECT id, user_id, chain_id, address FROM wallets WHERE chain_id <> 'solana' AND type='embedded' ORDER BY id`);
  let found = 0;
  for (let i = 0; i < ws.length; i += 10) {
    await Promise.all(ws.slice(i, i + 10).map(async (w) => {
      try {
        const { holdings, failed } = await loadBalances([{ chain: w.chain_id, address: w.address }]);
        if (failed.length) return; // never judge a wallet from a failed read
        const snap = await query<{ symbol: string; amount: string }>('SELECT symbol, amount FROM balance_snapshots WHERE wallet_id=$1', [w.id]);
        const prev = snap.length ? new Map(snap.map((r) => [r.symbol, Number(r.amount)])) : null;
        const { incoming, next } = diffBalances(prev, holdings);
        for (const [symbol, amount] of next) {
          await query(`INSERT INTO balance_snapshots (wallet_id, symbol, amount) VALUES ($1,$2,$3)
                       ON CONFLICT (wallet_id, symbol) DO UPDATE SET amount=$3, updated_at=now()`, [w.id, symbol, amount]);
        }
        for (const d of incoming) {
          await query(`INSERT INTO chain_deposits (user_id, wallet_id, chain_id, asset, amount, usd_value) VALUES ($1,$2,$3,$4,$5,$6)`,
            [w.user_id, w.id, w.chain_id, d.symbol, d.amount, d.usd || null]);
          await notify(null, w.user_id, 'deposit.completed', { asset: d.symbol, chain: w.chain_id, amount: d.amount, usd: d.usd, supported: true });
          found++;
        }
      } catch (e: any) { console.error('[deposits] other-chain scan failed', w.chain_id, e?.message); }
    }));
  }
  return found;
}
