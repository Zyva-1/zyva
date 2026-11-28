import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { createQuote } from '@/lib/orders/quote';
import { ensureToken } from '@/lib/tokens';
import { QUOTE_ASSETS } from '@/lib/solana/constants';
import { toBaseUnits } from '@/lib/units';
import { ZyvaError } from '@/types';

const Body = z.object({
  mint: z.string().min(32).max(44),
  side: z.enum(['buy', 'sell']),
  quoteAsset: z.enum(['SOL', 'USDC']).default('SOL'),
  /** decimal string. buy: amount of quoteAsset to spend. sell: amount of the token to sell (or use percent) */
  amount: z.string().optional(),
  /** sell only: percent of the position to sell (1-100) */
  percent: z.number().min(1).max(100).optional(),
  slippageBps: z.number().int().min(1).max(5000).default(100),
});

export const POST = route({ ratePerSec: 10, name: 'quotes' }, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  const wallet = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [user.id]);
  if (!wallet) throw new ZyvaError('WALLET_NOT_READY', 'Wallet not ready', 409);
  const token = await ensureToken(b.mint);

  let amount: bigint;
  if (b.side === 'buy') {
    if (!b.amount) throw new ZyvaError('VALIDATION_ERROR', 'amount is required for buys', 422);
    amount = toBaseUnits(b.amount, QUOTE_ASSETS[b.quoteAsset].decimals);
  } else if (b.percent) {
    const pos = await one<{ qty: string }>('SELECT qty FROM positions WHERE user_id=$1 AND token_id=$2', [user.id, token.id]);
    if (!pos || BigInt(pos.qty) === 0n) throw new ZyvaError('INSUFFICIENT_BALANCE', 'You do not hold this token', 409);
    amount = (BigInt(pos.qty) * BigInt(Math.round(b.percent * 100))) / 10_000n;
  } else {
    if (!b.amount) throw new ZyvaError('VALIDATION_ERROR', 'amount or percent is required for sells', 422);
    amount = toBaseUnits(b.amount, token.decimals);
  }

  const q = await createQuote({
    userId: user.id, walletAddress: wallet.address, mint: b.mint, side: b.side, quoteAsset: b.quoteAsset, amount, slippageBps: b.slippageBps,
  });
  return json(q);
});
