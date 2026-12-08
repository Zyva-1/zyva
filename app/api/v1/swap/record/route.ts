import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { LIFI_DIAMOND } from '@/lib/chains/swap';
import { isEvmChain, verifyEvmTransfer } from '@/lib/chains/evm';
import { ZyvaError } from '@/types';

const Q = z.object({
  fromChain: z.string(), toChain: z.string(), fromSymbol: z.string(), toSymbol: z.string(), fromToken: z.string().optional(), toToken: z.string().optional(), fromAmount: z.string(), toAmount: z.string(), toAmountMin: z.string(),
  usdIn: z.number(), feeUsd: z.number(), tx: z.object({ chainId: z.number(), to: z.string(), data: z.string(), value: z.string() }),
});
const Body = z.object({ quote: Q, txHash: z.string() });

/** After the wallet sends a swap, the browser reports the hash. We check on chain that it is the transaction we quoted, from this user's wallet, to LI.FI's contract. */
export const POST = route({ ratePerSec: 2, name: 'swap-record' }, async ({ req, user }) => {
  const { quote: q, txHash } = Body.parse(await req.json());
  if (!isEvmChain(q.fromChain) || !(isEvmChain(q.toChain) || q.toChain === 'solana') || q.tx.to.toLowerCase() !== LIFI_DIAMOND.toLowerCase()) throw new ZyvaError('INVALID_REQUEST', 'Not a Zyva swap', 422);
  const w = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id=$2 AND type='embedded'`, [user.id, q.fromChain]);
  if (!w) throw new ZyvaError('WALLET_NOT_READY', 'Wallet not ready', 409);
  await verifyEvmTransfer(q.fromChain, txHash, { from: w.address, req: q.tx });
  const row = await one<{ id: string }>(
    `INSERT INTO swaps (user_id, from_chain, to_chain, from_symbol, to_symbol, from_amount, to_amount_min, to_amount_est, usd_value, fee_usd, tx_hash, from_token, to_token)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (from_chain, tx_hash) DO NOTHING RETURNING id`,
    [user.id, q.fromChain, q.toChain, q.fromSymbol, q.toSymbol, q.fromAmount, q.toAmountMin, q.toAmount, q.usdIn.toFixed(8), q.feeUsd.toFixed(8), txHash, q.fromToken ?? null, q.toToken ?? null]);
  return json({ id: row?.id ?? null, status: 'submitted' });
});
