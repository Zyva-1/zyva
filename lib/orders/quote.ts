import { chainBalances } from '@/lib/portfolio';
import { MIN_TRADE_USD_MICRO } from '@/lib/fees/engine';
import { isWrapped } from '@/lib/solana/verified';
import { PublicKey } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { one, query } from '@/lib/db';
import { connection } from '@/lib/solana/connection';
import { getQuote as jupiterQuote } from '@/lib/jupiter/client';
import { pumpCurveStatus, pumpQuote } from '@/lib/venues/pumpfun';
import { getUsdPrice } from '@/lib/market-data/dexscreener';
import { ensureToken } from '@/lib/tokens';
import { assertFeatureOn } from '@/lib/killswitch';
import {
  ATA_RENT_LAMPORTS, MIN_NETWORK_FEE_LAMPORTS, QUOTE_ASSETS, QUOTE_TTL_MS, type QuoteAsset,
} from '@/lib/solana/constants';
import {
  buildDisclosure, computeFee, DEFAULT_SCHEDULE, formatUsdMicro, parseUsdMicro, pickSchedule, splitBuyInput,
  splitSellOutput,
} from '@/lib/fees/engine';
import { type FeeSchedule, type Side, ZyvaError } from '@/types';

/**
 * Jupiter quote. If Jupiter has no route because the token is still on Pump.fun's bonding curve, we quote the curve instead
 * and mark the quote `venue: 'pump'` so the executor builds the trade with Pump's own instructions.
 * (Curve trades are paid and settled in SOL only.)
 */
async function getQuote(p: Parameters<typeof jupiterQuote>[0]) {
  try { return await jupiterQuote(p); }
  catch (e) {
    if (e instanceof ZyvaError && e.code === 'NO_ROUTE') {
      const isBuy = p.inputMint === QUOTE_ASSETS.SOL.mint || p.inputMint === QUOTE_ASSETS.USDC.mint;
      const mint = isBuy ? p.outputMint : p.inputMint;
      if ((await pumpCurveStatus(mint)) === 'live') {
        const payMint = isBuy ? p.inputMint : p.outputMint;
        if (payMint !== QUOTE_ASSETS.SOL.mint) throw new ZyvaError('PUMP_SOL_ONLY', 'This token is still on Pump.fun’s curve, where you can only trade with SOL. Switch to SOL.', 422);
        const q = await pumpQuote({ mint, side: isBuy ? 'buy' : 'sell', amountIn: p.amount, slippageBps: p.slippageBps });
        return {
          inputMint: p.inputMint, outputMint: p.outputMint, inAmount: p.amount.toString(), outAmount: q.outAmount.toString(),
          otherAmountThreshold: q.minOut.toString(), swapMode: 'ExactIn', slippageBps: p.slippageBps, priceImpactPct: q.priceImpactPct,
          routePlan: [{ swapInfo: { label: 'Pump.fun bonding curve' } }], venue: 'pump',
        } as Awaited<ReturnType<typeof jupiterQuote>>;
      }
    }
    throw e;
  }
}

export const PRIORITY_FEE_CAP_LAMPORTS = 1_000_000; // 0.001 SOL cap
const ESTIMATED_PRIORITY_LAMPORTS = 100_000n;

let schedCache: { at: number; v: FeeSchedule[] } | null = null;
export async function loadSchedules(): Promise<FeeSchedule[]> {
  if (schedCache && Date.now() - schedCache.at < 30_000) return schedCache.v;   // fee tiers change rarely: skip a database trip on most quotes
  const v = await loadSchedulesFresh();
  schedCache = { at: Date.now(), v };
  return v;
}
async function loadSchedulesFresh(): Promise<FeeSchedule[]> {
  const rows = await query<{ version: number; tiers: any; effective_from: string }>(
    'SELECT version, tiers, effective_from FROM fee_schedules ORDER BY version',
  );
  if (rows.length === 0) return [DEFAULT_SCHEDULE];
  return rows.map((r) => ({ version: r.version, tiers: r.tiers, effectiveFrom: new Date(r.effective_from).toISOString() }));
}

const pow10 = (n: number) => 10n ** BigInt(n);
/** USD value (micro) of `amount` base units of an asset priced at `priceUsd`. */
function usdMicroOf(amount: bigint, decimals: number, priceUsd: number): bigint {
  // do the multiply in micro-USD-per-token integer space to avoid float drift on the amount
  const priceMicro = BigInt(Math.round(priceUsd * 1e6));
  return (amount * priceMicro) / pow10(decimals);
}

export interface QuoteRequest {
  userId: string;
  walletAddress: string;
  mint: string;            // the traded token
  side: Side;
  quoteAsset: QuoteAsset;  // what you pay with (buy) / receive (sell)
  amount: bigint;          // buy: base units of quoteAsset (total spend). sell: base units of the token
  slippageBps: number;
}

export async function createQuote(r: QuoteRequest) {
  // These lookups do not depend on each other, so they run together instead of one after another (each is a network or database trip).
  const qa = QUOTE_ASSETS[r.quoteAsset];
  const ataAddr = r.side === 'buy' ? getAssociatedTokenAddressSync(new PublicKey(r.mint), new PublicKey(r.walletAddress), true) : null;
  const [, token, qaUsd, schedules, ataInfo] = await Promise.all([
    assertFeatureOn('trading', r.mint),
    ensureToken(r.mint),
    getUsdPrice(qa.mint),
    loadSchedules(),
    ataAddr ? connection().getAccountInfo(ataAddr).catch(() => null) : Promise.resolve(null),
  ]);
  if (r.side === 'buy' && isWrapped({ mint: r.mint, name: (token as any).name, symbol: (token as any).symbol })) throw new ZyvaError('WRAPPED_NOT_OFFERED', 'Zyva does not offer wrapped or bridged coins. To get real BTC or ETH use Cross-chain in your wallet.', 403);
  if (token.blocked || token.risk_level === 'blocked') throw new ZyvaError('TOKEN_BLOCKED', 'This token is blocked for safety reasons', 403);
  if (r.slippageBps < 1 || r.slippageBps > 5000) throw new ZyvaError('VALIDATION_ERROR', 'Slippage must be between 0.01% and 50%', 422);
  if (r.amount <= 0n) throw new ZyvaError('INVALID_AMOUNT', 'Amount must be positive', 400);

  const schedule = pickSchedule(schedules, new Date());

  let quote, feeQuote, estOut: bigint, amountIn: bigint, notionalMicro: bigint;

  if (r.side === 'buy') {
    amountIn = r.amount;
    notionalMicro = usdMicroOf(amountIn, qa.decimals, qaUsd);               // USD value of the INPUT
    feeQuote = computeFee({ schedule, side: 'buy', notionalUsdMicro: notionalMicro, feeBaseAmount: amountIn, feeAsset: r.quoteAsset });
    const { swapIn } = splitBuyInput(amountIn, feeQuote.feeAmount);
    quote = await getQuote({ inputMint: qa.mint, outputMint: r.mint, amount: swapIn, slippageBps: r.slippageBps });
    estOut = BigInt(quote.outAmount);
  } else {
    amountIn = r.amount;
    quote = await getQuote({ inputMint: r.mint, outputMint: qa.mint, amount: amountIn, slippageBps: r.slippageBps });
    const swapOut = BigInt(quote.outAmount);
    notionalMicro = usdMicroOf(swapOut, qa.decimals, qaUsd);                // USD value of the OUTPUT
    // Selling everything you hold is always allowed, even when it is worth less than the minimum trade size.
    let sellsAll = false;
    if (notionalMicro < MIN_TRADE_USD_MICRO) {
      const held = (await chainBalances(r.walletAddress).catch(() => null))?.byMint.get(r.mint) ?? 0n;
      sellsAll = held > 0n && amountIn >= held;
    }
    feeQuote = computeFee({ schedule, side: 'sell', notionalUsdMicro: notionalMicro, feeBaseAmount: swapOut, feeAsset: r.quoteAsset, allowBelowMin: sellsAll });
    estOut = splitSellOutput(swapOut, feeQuote.feeAmount).userReceives;
  }

  // Network fee = base + priority estimate + rent if the user needs a new token account (buys)
  let networkFee = MIN_NETWORK_FEE_LAMPORTS + ESTIMATED_PRIORITY_LAMPORTS;
  if (r.side === 'buy') {
    if (!ataInfo) networkFee += ATA_RENT_LAMPORTS;
  }

  const disclosure = {
    ...buildDisclosure(feeQuote, networkFee, quote.priceImpactPct, r.slippageBps),
    quoteAssetUsd: qaUsd,
    notionalUsd: formatUsdMicro(notionalMicro),
  };
  const expiresAt = new Date(Date.now() + QUOTE_TTL_MS);

  const row = await one<{ id: string }>(
    `INSERT INTO quotes (user_id, side, token_in, token_out, amount_in, est_out, slippage_bps, route, disclosure,
                         fee_bps, fee_tier, fee_schedule_version, fee_amount, fee_asset, fee_usd, notional_usd, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
    [
      r.userId, r.side, quote.inputMint, quote.outputMint, amountIn.toString(), estOut.toString(), r.slippageBps,
      JSON.stringify(quote), JSON.stringify(disclosure), feeQuote.rateBps, feeQuote.tier, feeQuote.scheduleVersion,
      feeQuote.feeAmount.toString(), feeQuote.feeAsset, formatUsdMicro(feeQuote.feeUsdMicro), formatUsdMicro(notionalMicro), expiresAt,
    ],
  );

  return {
    quoteId: row!.id,
    side: r.side,
    token: { mint: token.address, symbol: token.symbol, decimals: token.decimals, risk: token.risk_level },
    quoteAsset: r.quoteAsset,
    amountIn: amountIn.toString(),
    estOut: estOut.toString(),
    minOut: quote.otherAmountThreshold,
    route: quote.routePlan,
    disclosure,
    expiresAt: expiresAt.toISOString(),
  };
}

export { parseUsdMicro };
