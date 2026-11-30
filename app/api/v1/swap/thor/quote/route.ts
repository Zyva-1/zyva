import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one } from '@/lib/db';
import { assertFeatureOn } from '@/lib/killswitch';
import { pricesUsd } from '@/lib/chains/balances';
import { toBaseUnits } from '@/lib/units';
import { thorDest, thorQuote, thorSource, verifiedInbound } from '@/lib/chains/thor';
import { planThorPayment } from '@/lib/chains/thor-plan';
import { MIN_SWAP_USD } from '@/lib/chains/swap';
import { loadBalances } from '@/lib/chains/balances';
import { ZyvaError } from '@/types';

const Body = z.object({ fromChain: z.string(), toChain: z.string(), fromSymbol: z.string().max(10), toSymbol: z.string().max(10), amount: z.string(), publicKey: z.string().max(200).optional() });

/** Prices the swap, builds the payment the user must sign, and saves it as a pending swap. Nothing moves until the user signs and sends it. */
export const POST = route({ ratePerSec: 1, name: 'thor-quote' }, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  await assertFeatureOn('trading');
  const from = thorSource(b.fromChain, b.fromSymbol), to = thorDest(b.toChain, b.toSymbol);
  if (!from || !to) throw new ZyvaError('UNSUPPORTED_ASSET', 'That swap is not available', 422);
  if (from.chain === to.chain && from.asset === to.asset) throw new ZyvaError('INVALID_SWAP', 'Pick two different coins', 422);
  const EVMS = ['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'avalanche'];
  const wal = async (chain: string) => one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND type='embedded' AND chain_id = ANY($2) ORDER BY (chain_id=$3) DESC LIMIT 1`, [user.id, EVMS.includes(chain) ? [chain, 'ethereum'] : [chain], chain]);
  const [fw, tw] = await Promise.all([wal(from.chain), wal(to.chain)]);
  if (!fw || !tw) throw new ZyvaError('WALLET_NOT_READY', 'Your wallet for one of those networks is not ready yet', 409);
  const amount = toBaseUnits(b.amount, from.decimals);
  if (amount <= 0n) throw new ZyvaError('INVALID_AMOUNT', 'Amount must be positive', 400);
  const px = (await pricesUsd([from.symbol]))[from.symbol] ?? 0;
  const usdIn = (Number(amount) / 10 ** from.decimals) * px;
  if (px > 0 && usdIn < MIN_SWAP_USD) throw new ZyvaError('AMOUNT_TOO_SMALL', `Minimum swap is $${MIN_SWAP_USD}`, 422);

  // Check the balance first, so a user with too little gets a plain answer instead of a provider error.
  const bal = await loadBalances([{ chain: from.chain, address: fw.address }]).catch(() => null);
  if (bal && !bal.failed.length) {
    const have = bal.holdings.filter((h) => h.symbol === from.symbol).reduce((a, h) => a + Number(h.amount), 0);
    const need = Number(amount) / 10 ** from.decimals;
    if (have < need) throw new ZyvaError('INSUFFICIENT_BALANCE', have <= 0 ? `You have no ${from.symbol} in your Zyva wallet. Deposit some first.` : `Not enough ${from.symbol}. You have ${have} and need ${need} (plus a small network fee).`, 422);
  }
  const down = (what: string) => (e: any) => {
    if (e instanceof ZyvaError) throw e;
    console.warn(`[thor-quote] ${what}: ${e?.message}`);
    throw new ZyvaError('UPSTREAM_UNAVAILABLE', `${what} is not responding right now. Nothing was sent. Please try again in a minute.`, 503);
  };
  const q = await thorQuote({ from, to, amountBase: amount, destination: tw.address, usdIn }).catch(down('The swap service (THORChain)'));
  const vault = await verifiedInbound(from.code).catch(down('The swap service (THORChain)'));
  const plan: any = await planThorPayment(from, { from: fw.address, vault: vault.address, amount, memo: q.memo, publicKey: b.publicKey, gasRate: vault.gasRate }).catch(down(`The ${from.symbol} network`));
  const signer = from.chain === 'xrp' ? 'xrpl' : from.chain === 'tron' ? 'tron' : 'bitcoin-segwit';
  const row = await one<{ id: string }>(
    `INSERT INTO swaps (user_id, from_chain, to_chain, from_symbol, to_symbol, from_amount, to_amount_min, to_amount_est, usd_value, fee_usd, tx_hash, status, engine, plan, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,0,0,$7,$8,NULL,'pending','thorchain',$9, to_timestamp($10)) RETURNING id`,
    [user.id, from.chain, to.chain, from.symbol, to.symbol, amount.toString(), usdIn.toFixed(8), q.feeUsd.toFixed(8), JSON.stringify({ ...plan, signer, memo: q.memo, publicKey: b.publicKey, vault: vault.address, expectOut: q.expectedOut, outSymbol: to.symbol }), q.expiry]);
  return json({ id: row!.id, fromSymbol: from.symbol, toSymbol: to.symbol, toChain: to.chain, amount: b.amount, expectedOut: q.expectedOut, minOut: q.minOut, feeUsd: q.feeUsd, slippageBps: q.slippageBps, etaSec: q.etaSec, warning: q.warning, usdIn, hashes: plan.hashes, expiresAt: q.expiry });
});
