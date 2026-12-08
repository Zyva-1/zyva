import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';
import { EVM_TRADE_CHAINS, getEvmPairs, type EvmTradeChain } from '@/lib/market-data/dexscreener';
import { erc20Balance, erc20Meta, CHAIN_NAME } from '@/lib/chains/evm-trade';

/** Coins this user has bought on Base, Ethereum or BNB Chain through Zyva, with what they hold now. Balances are read from the chain. */
export const GET = route({ ratePerSec: 2, name: 'evm-holdings' }, async ({ user }) => {
  const rows = await query<{ chain: string; token: string; wallet: string }>(
    `SELECT DISTINCT s.to_chain AS chain, s.to_token AS token, w.address AS wallet
       FROM swaps s JOIN wallets w ON w.user_id = s.user_id AND w.chain_id = s.to_chain AND w.type = 'embedded'
      WHERE s.user_id = $1 AND s.to_chain = ANY($2) AND s.to_token IS NOT NULL LIMIT 60`, [user.id, [...EVM_TRADE_CHAINS]]);
  const items: any[] = [];
  for (const chain of EVM_TRADE_CHAINS as readonly EvmTradeChain[]) {
    const mine = rows.filter((r) => r.chain === chain);
    if (!mine.length) continue;
    const prices = await getEvmPairs(chain, mine.map((r) => r.token)).catch(() => new Map());
    const got = await Promise.all(mine.map(async (r) => {
      try {
        const [raw, meta] = await Promise.all([erc20Balance(chain, r.token, r.wallet), erc20Meta(chain, r.token)]);
        if (raw <= 0n) return null;
        const p = prices.get(r.token.toLowerCase());
        const amount = Number(raw) / 10 ** meta.decimals;
        return { chain, chainName: CHAIN_NAME[chain], address: r.token, symbol: p?.symbol ?? meta.symbol, name: p?.name ?? meta.symbol, imageUrl: p?.imageUrl ?? null, amount, priceUsd: p?.priceUsd ?? null, usd: p ? amount * p.priceUsd : null, change24: p?.change.h24 ?? null };
      } catch { return null; }
    }));
    items.push(...got.filter(Boolean));
  }
  items.sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0));
  return json({ items });
});
