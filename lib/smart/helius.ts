import { isQuoteMint } from '@/lib/smart/signal';

const SOL = 'So11111111111111111111111111111111111111112';
const USD_STABLE = new Set(['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNyFNFKpYzKd9oN1Pn']);

export interface ParsedBuy { wallet: string; mint: string; usd: number; sig: string; at: Date }

/** Turns Helius "enhanced transaction" payloads into buys by tracked wallets: the wallet received a non-SOL/stable token and paid SOL or a stablecoin in the same swap. */
export function parseHeliusBuys(txs: any[], tracked: Set<string>, solUsd: number): ParsedBuy[] {
  const out: ParsedBuy[] = [];
  for (const tx of Array.isArray(txs) ? txs : []) {
    if (!tx || tx.transactionError || !tx.signature) continue;
    if (tx.type && !['SWAP', 'UNKNOWN'].includes(tx.type)) continue;
    const wallet: string | undefined = tx.feePayer;
    if (!wallet || !tracked.has(wallet)) continue;
    const transfers: any[] = tx.tokenTransfers ?? [];
    const received = transfers.filter((t) => t.toUserAccount === wallet && t.mint && !isQuoteMint(t.mint) && Number(t.tokenAmount) > 0);
    if (!received.length) continue;
    let usd = 0;
    for (const t of transfers) {
      if (t.fromUserAccount !== wallet) continue;
      if (USD_STABLE.has(t.mint)) usd += Number(t.tokenAmount) || 0;
      else if (t.mint === SOL) usd += (Number(t.tokenAmount) || 0) * solUsd;
    }
    if (usd === 0) for (const n of tx.nativeTransfers ?? []) if (n.fromUserAccount === wallet) usd += ((Number(n.amount) || 0) / 1e9) * solUsd;
    if (usd <= 0) continue;
    // If several tokens arrived (a route through intermediates), the one with the largest amount received is the target.
    const target = received.sort((a, b) => Number(b.tokenAmount) - Number(a.tokenAmount))[0];
    out.push({ wallet, mint: target.mint, usd, sig: tx.signature, at: tx.timestamp ? new Date(tx.timestamp * 1000) : new Date() });
  }
  return out;
}
