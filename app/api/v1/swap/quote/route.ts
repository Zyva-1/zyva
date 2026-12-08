import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { assertFeatureOn } from '@/lib/killswitch';
import { approvalFor, quoteSwap, resolveToken, MIN_SWAP_USD } from '@/lib/chains/swap';
import { buyBlocker, evmPairOrThrow, securityCheck } from '@/lib/chains/evm-trade';
import { EVM_ADDRESS, isEvmTradeChain } from '@/lib/market-data/dexscreener';
import { toBaseUnits } from '@/lib/units';
import { ZyvaError } from '@/types';

const Body = z.object({ fromChain: z.string(), toChain: z.string(), fromSymbol: z.string().max(42), toSymbol: z.string().max(42), amount: z.string(), slippage: z.number().min(0.005).max(0.3).optional() });

export const POST = route({ ratePerSec: 2, name: 'swap-quote' }, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  await assertFeatureOn('trading');
  const w = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id=$2 AND type='embedded'`, [user.id, b.fromChain]);
  if (!w) throw new ZyvaError('WALLET_NOT_READY', 'Your wallet for that network is not ready yet', 409);
  const amount = toBaseUnits(b.amount, (await resolveToken(b.fromChain, b.fromSymbol)).decimals);
  // Buying a coin by its address: it must have a real market and pass the scam check. Selling is never blocked.
  if (EVM_ADDRESS.test(b.toSymbol) && isEvmTradeChain(b.toChain)) {
    const [pair, sec] = await Promise.all([evmPairOrThrow(b.toChain, b.toSymbol), securityCheck(b.toChain, b.toSymbol)]);
    const why = buyBlocker(pair, sec);
    if (why) throw new ZyvaError('TOKEN_BLOCKED', why, 422);
  }
  if (amount <= 0n) throw new ZyvaError('INVALID_AMOUNT', 'Amount must be positive', 400);
  let toWallet: string | undefined;
  if (b.toChain === 'solana') {
    const sw = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [user.id]);
    if (!sw) throw new ZyvaError('WALLET_NOT_READY', 'Your Solana wallet is not ready yet', 409);
    toWallet = sw.address;
  }
  const q = await quoteSwap({ ...b, amount, wallet: w.address, toWallet });
  if (q.usdIn > 0 && q.usdIn < MIN_SWAP_USD) throw new ZyvaError('AMOUNT_TOO_SMALL', `Minimum swap is $${MIN_SWAP_USD}`, 422);
  q.approval = await approvalFor(b.fromChain, b.fromSymbol, w.address, amount);
  return json(q);
});
