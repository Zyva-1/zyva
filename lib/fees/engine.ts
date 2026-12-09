import { FeeQuote, FeeSchedule, FeeTier, Side, ZyvaError } from '@/types';

/**
 * Zyva fee engine.
 *
 * PURE and VERSIONED. No I/O, no Date.now(), no floats on money paths.
 * USD values are handled as integer micro-USD (1e-6) bigint; token amounts as base-unit bigint.
 * Quotes, receipts and accounting must all call this one function.
 */

export const USD_MICRO = 1_000_000n;
/** The fee schedule's floor. Always $5: the first tier starts here. */
export const SCHEDULE_FLOOR_USD_MICRO = 5n * USD_MICRO;
/** Smallest trade allowed. $5 in production; set MIN_TRADE_USD (e.g. 1) only for small-money testing. Trades under $5 pay the first tier's rate. */
export const MIN_TRADE_USD_MICRO = (() => {
  const v = Number(process.env.MIN_TRADE_USD ?? 5);
  return Number.isFinite(v) && v >= 0.5 && v <= 5 ? BigInt(Math.round(v * 1_000_000)) : SCHEDULE_FLOOR_USD_MICRO;
})();
const BPS_DENOM = 10_000n;

export const DEFAULT_SCHEDULE: FeeSchedule = {
  version: 1,
  effectiveFrom: '2026-11-01T00:00:00Z',
  tiers: [
    { tier: 'T1', minUsd: '5.00', maxUsd: '50.00', rateBps: 50 },
    { tier: 'T2', minUsd: '50.00', maxUsd: '250.00', rateBps: 40 },
    { tier: 'T3', minUsd: '250.00', maxUsd: '1000.00', rateBps: 30 },
    { tier: 'T4', minUsd: '1000.00', maxUsd: '5000.00', rateBps: 25 },
    { tier: 'T5', minUsd: '5000.00', maxUsd: null, rateBps: 20 },
  ],
};

/** Parse a decimal USD string ("50.00", "0.5", "1234") into micro-USD. Truncates beyond 6dp. */
export function parseUsdMicro(value: string | number): bigint {
  const s = typeof value === 'number' ? value.toFixed(6) : value.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) {
    throw new ZyvaError('INVALID_AMOUNT', `Invalid USD amount: ${value}`);
  }
  const [whole, frac = ''] = s.split('.');
  const fracPadded = (frac + '000000').slice(0, 6);
  return BigInt(whole) * USD_MICRO + BigInt(fracPadded);
}

export function formatUsdMicro(micro: bigint): string {
  const neg = micro < 0n;
  const abs = neg ? -micro : micro;
  const whole = abs / USD_MICRO;
  const frac = (abs % USD_MICRO).toString().padStart(6, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

function ceilDiv(a: bigint, b: bigint): bigint {
  return (a + b - 1n) / b;
}

/** Validate a schedule: sorted, contiguous, no overlaps, last tier unbounded. Throws on a bad config. */
export function validateSchedule(schedule: FeeSchedule): void {
  const { tiers } = schedule;
  if (tiers.length === 0) throw new Error('Fee schedule has no tiers');
  if (parseUsdMicro(tiers[0].minUsd) !== SCHEDULE_FLOOR_USD_MICRO) {
    throw new Error('First tier must start at the minimum trade size');
  }
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    if (!Number.isInteger(t.rateBps) || t.rateBps < 0 || t.rateBps > 1000) {
      throw new Error(`Tier ${t.tier}: invalid rateBps`);
    }
    const isLast = i === tiers.length - 1;
    if (isLast !== (t.maxUsd === null)) {
      throw new Error('Only the last tier may be unbounded');
    }
    if (!isLast) {
      const next = tiers[i + 1];
      if (parseUsdMicro(t.maxUsd as string) !== parseUsdMicro(next.minUsd)) {
        throw new Error(`Gap/overlap between ${t.tier} and ${next.tier}`);
      }
    }
  }
}

/** Latest schedule whose effectiveFrom <= at. */
export function pickSchedule(schedules: FeeSchedule[], at: Date): FeeSchedule {
  const eligible = schedules
    .filter((s) => new Date(s.effectiveFrom).getTime() <= at.getTime())
    .sort((a, b) => b.version - a.version);
  if (eligible.length === 0) throw new Error('No fee schedule effective at the given time');
  return eligible[0];
}

/**
 * Lower-inclusive boundaries: $50.00 lands in T2 (0.40%).
 * Throws BELOW_MIN_SIZE under $5.00.
 */
export function selectTier(schedule: FeeSchedule, notionalUsdMicro: bigint, allowBelowMin = false): FeeTier {
  if (notionalUsdMicro < MIN_TRADE_USD_MICRO && !allowBelowMin) {
    const min = (Number(MIN_TRADE_USD_MICRO) / 1e6).toFixed(2);
    // Show the real amount with more decimals when it would otherwise round up to the minimum (e.g. $0.998 looking like $1.00).
    const have = Number(notionalUsdMicro) / 1e6;
    const shown = have.toFixed(2) === min ? have.toFixed(3) : have.toFixed(2);
    throw new ZyvaError('BELOW_MIN_SIZE', `The smallest trade is $${min}. This one is worth $${shown}, so add a little more.`);
  }
  if (notionalUsdMicro < parseUsdMicro(schedule.tiers[0].minUsd)) return schedule.tiers[0];
  for (const t of schedule.tiers) {
    const min = parseUsdMicro(t.minUsd);
    const max = t.maxUsd === null ? null : parseUsdMicro(t.maxUsd);
    if (notionalUsdMicro >= min && (max === null || notionalUsdMicro < max)) return t;
  }
  /* c8 ignore next */
  throw new Error('No tier matched; schedule is invalid');
}

/**
 * Notional = USD value of the INPUT token for buys, of the OUTPUT token for sells, at quote time.
 */
export function notionalFor(side: Side, inputUsdMicro: bigint, outputUsdMicro: bigint): bigint {
  return side === 'buy' ? inputUsdMicro : outputUsdMicro;
}

export interface ComputeFeeParams {
  schedule: FeeSchedule;
  side: Side;
  notionalUsdMicro: bigint;
  /**
   * Base units of the asset the fee is collected in:
   * buys -> the input asset (SOL/USDC) total spend; sells -> the output asset (SOL/USDC) received.
   */
  feeBaseAmount: bigint;
  /** Selling a whole balance that is worth less than the minimum is allowed, so nobody is stuck with a coin they cannot sell. */
  allowBelowMin?: boolean;
  feeAsset: string;
}

/** fee = ceil(amount * rateBps / 10000). Ceil so the platform is never short by rounding. */
export function computeFee(p: ComputeFeeParams): FeeQuote {
  if (p.feeBaseAmount <= 0n) throw new ZyvaError('INVALID_AMOUNT', 'Amount must be positive');
  const tier = selectTier(p.schedule, p.notionalUsdMicro, p.allowBelowMin);
  const rate = BigInt(tier.rateBps);
  return {
    scheduleVersion: p.schedule.version,
    tier: tier.tier,
    rateBps: tier.rateBps,
    feeAmount: ceilDiv(p.feeBaseAmount * rate, BPS_DENOM),
    feeAsset: p.feeAsset,
    feeUsdMicro: ceilDiv(p.notionalUsdMicro * rate, BPS_DENOM),
    notionalUsdMicro: p.notionalUsdMicro,
  };
}

/** Buys: user's total spend X; fee comes off first, remainder goes into the swap. */
export function splitBuyInput(totalIn: bigint, feeAmount: bigint): { swapIn: bigint; fee: bigint } {
  if (feeAmount >= totalIn) throw new ZyvaError('BELOW_MIN_SIZE', 'Amount too small to cover fee');
  return { swapIn: totalIn - feeAmount, fee: feeAmount };
}

/** Sells: fee comes out of swap output; user receives the rest. */
export function splitSellOutput(swapOut: bigint, feeAmount: bigint): { userReceives: bigint; fee: bigint } {
  if (feeAmount >= swapOut) throw new ZyvaError('BELOW_MIN_SIZE', 'Amount too small to cover fee');
  return { userReceives: swapOut - feeAmount, fee: feeAmount };
}

/** The four disclosure lines shown on every quote and receipt. */
export interface FeeDisclosure {
  zyvaFee: { rateBps: number; amount: string; asset: string; usd: string; tier: string };
  networkFee: { lamports: string };
  priceImpactPct: string;
  maxSlippageBps: number;
}

export function buildDisclosure(
  fee: FeeQuote,
  networkFeeLamports: bigint,
  priceImpactPct: string,
  slippageBps: number,
): FeeDisclosure {
  return {
    zyvaFee: {
      rateBps: fee.rateBps,
      amount: fee.feeAmount.toString(),
      asset: fee.feeAsset,
      usd: formatUsdMicro(fee.feeUsdMicro),
      tier: fee.tier,
    },
    networkFee: { lamports: networkFeeLamports.toString() },
    priceImpactPct,
    maxSlippageBps: slippageBps,
  };
}
