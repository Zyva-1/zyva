import { route, json } from '@/lib/api/http';
import { chainBalances } from '@/lib/portfolio';
import { getTokenPair } from '@/lib/market-data/dexscreener';
import { DEPOSIT_ASSETS } from '@/lib/solana/constants';
import { query, one } from '@/lib/db';
import { mintDecimals } from '@/lib/wallet/withdraw';
import { CHAINS } from '@/lib/wallet/assets';
import { evmAssets, isEvmChain } from '@/lib/chains/evm';
import { sendOptions, MEMO_LABEL } from '@/lib/chains/send';

/** Everything this user can send right now: one entry per (network, coin) for wallets they actually have. */
export const GET = route({}, async ({ user }) => {
  const ws = await query<{ chain_id: string; address: string }>(`SELECT chain_id, address FROM wallets WHERE user_id=$1 AND type='embedded'`, [user.id]);
  const out: { chain: string; label: string; symbol: string; decimals: number; address: string; memoLabel?: string; id?: string }[] = [];
  for (const w of ws) {
    const label = CHAINS[w.chain_id]?.label ?? w.chain_id;
    if (w.chain_id === 'solana') for (const [symbol, decimals] of [['SOL', 9], ['USDC', 6], ['USDT', 6]] as const) out.push({ chain: 'solana', label, symbol, decimals, address: w.address });
    if (w.chain_id === 'solana') await solanaTokens(w.address).then((l) => { for (const t of l) out.push({ chain: 'solana', label, symbol: t.symbol, decimals: t.decimals, address: w.address, id: t.mint }); }).catch(() => undefined);
    else if (isEvmChain(w.chain_id)) for (const a of evmAssets(w.chain_id)) out.push({ chain: w.chain_id, label, symbol: a.symbol, decimals: a.decimals, address: w.address });
    else for (const a of sendOptions(w.chain_id)) out.push({ chain: w.chain_id, label, symbol: a.symbol, decimals: a.decimals, address: w.address, memoLabel: MEMO_LABEL[w.chain_id] });
  }
  return json({ options: out });
});

/** Other tokens the wallet holds (memecoins etc.), so they can be sent too. */
async function solanaTokens(address: string) {
  const { byMint, token2022 } = await chainBalances(address);
  const known = new Set<string>(Object.values(DEPOSIT_ASSETS).map((a) => a.mint));
  const held = [...byMint.entries()].filter(([m, v]) => v > 0n && !known.has(m) && !token2022.has(m)).slice(0, 30);   // Token-2022 tokens cannot be sent out yet: they are sold instead
  // one database query for all the tokens we already know, then look up only the unknown ones (in parallel)
  const known2 = new Map((await query<{ address: string; symbol: string; decimals: number }>(`SELECT address, symbol, decimals FROM tokens WHERE chain_id='solana' AND address = ANY($1)`, [held.map(([m]) => m)])).map((t) => [t.address, t]));
  const rows = await Promise.all(held.map(async ([mint]) => {
    const t = known2.get(mint);
    if (t) return { mint, symbol: t.symbol, decimals: t.decimals };
    const [p, dec] = await Promise.all([getTokenPair(mint).catch(() => null), mintDecimals(mint).catch(() => null)]);
    return dec == null ? null : { mint, symbol: (p as any)?.symbol ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`, decimals: dec };
  }));
  const list = rows.filter(Boolean) as { mint: string; symbol: string; decimals: number }[];
  const seen = new Map<string, number>();
  return list.map((t) => { const n = (seen.get(t.symbol) ?? 0) + 1; seen.set(t.symbol, n); return n > 1 ? { ...t, symbol: `${t.symbol} ·${t.mint.slice(0, 4)}` } : t; });
}
