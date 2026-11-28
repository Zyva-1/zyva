import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { chainBalances } from '@/lib/portfolio';
import { toBaseUnits } from '@/lib/units';
import { evmAsset, isEvmChain, tokenBalance, validateEvmAddress } from '@/lib/chains/evm';
import { canBridge, quoteBridge, sourceOf } from '@/lib/chains/bridge';

const Body = z.object({ chain: z.string(), asset: z.string().min(2).max(10), amount: z.string(), toAddress: z.string().min(20).max(120) });

/**
 * Preview for "withdraw to another network": would this go through a bridge, and what would arrive and cost?
 * Read-only: nothing is signed or recorded. { bridge: false } means a normal same-network withdrawal.
 */
export const POST = route({ ratePerSec: 2, name: 'bridge-quote' }, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  if (!isEvmChain(b.chain) || !canBridge(b.chain, b.asset)) return json({ bridge: false });
  const [ew, sw] = await Promise.all([
    one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id=$2 AND type='embedded'`, [user.id, b.chain]),
    one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [user.id]),
  ]);
  if (!ew || !sw) return json({ bridge: false });
  const asset = evmAsset(b.chain, b.asset);
  const amount = toBaseUnits(b.amount, asset.decimals);
  if (amount <= 0n) return json({ bridge: false });
  const here = asset.contract ? await tokenBalance(b.chain, asset.contract, ew.address) : 0n;
  if (here >= amount) return json({ bridge: false });
  const src = sourceOf(b.asset);
  const srcAmount = toBaseUnits(b.amount, src.decimals);
  if (((await chainBalances(sw.address)).byMint.get(src.mint) ?? 0n) < srcAmount) return json({ bridge: false });
  const q = await quoteBridge({ owner: sw.address, toChain: b.chain, symbol: b.asset, amount: srcAmount, toAddress: validateEvmAddress(b.toAddress, ew.address) });
  return json({ bridge: true, toAmount: q.toAmount, toDecimals: q.toDecimals, costUsd: q.costUsd, etaSec: q.etaSec, tool: q.tool, symbol: q.symbol });
});
