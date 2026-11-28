import { route, json } from '@/lib/api/http';
import { query } from '@/lib/db';
import { loadBalances } from '@/lib/chains/balances';

/**
 * What the user holds on every chain except Solana (Solana comes from /portfolio).
 * Read straight from each chain, nothing is stored. `failed` lists chains that did not answer, so the app can say so
 * instead of showing a misleading zero.
 */
export const GET = route({ ratePerSec: 2, name: 'wallet-balances' }, async ({ user }) => {
  const wallets = await query<{ chain_id: string; address: string }>(
    `SELECT chain_id, address FROM wallets WHERE user_id=$1 AND type='embedded' AND chain_id <> 'solana'`, [user.id]);
  const { holdings, failed } = await loadBalances(wallets.map((w) => ({ chain: w.chain_id, address: w.address })));
  const total = holdings.reduce((a, h) => a + h.usd, 0);
  return json({ holdings, failed, totalUsd: total });
});
