import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { assertFeatureOn } from '@/lib/killswitch';
import { approvalFor, quoteSwap, tokenOn, MIN_SWAP_USD } from '@/lib/chains/swap';
import { toBaseUnits } from '@/lib/units';
import { ZyvaError } from '@/types';

const Body = z.object({ fromChain: z.string(), toChain: z.string(), fromSymbol: z.string().max(10), toSymbol: z.string().max(10), amount: z.string() });

export const POST = route({ ratePerSec: 2, name: 'swap-quote' }, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  await assertFeatureOn('trading');
  const w = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id=$2 AND type='embedded'`, [user.id, b.fromChain]);
  if (!w) throw new ZyvaError('WALLET_NOT_READY', 'Your wallet for that network is not ready yet', 409);
  const amount = toBaseUnits(b.amount, tokenOn(b.fromChain, b.fromSymbol).decimals);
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
