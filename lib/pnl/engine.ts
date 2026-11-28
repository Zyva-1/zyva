import { ZyvaError } from '@/types';

/**
 * Zyva PnL engine: weighted-average cost, from our own recorded fills ONLY.
 * All money in integer micro-USD (1e-6), token quantities in base units (bigint).
 * Tracks TOTAL cost basis (not a rounded average) so there is no rounding drift.
 *
 * Fee treatment: fees paid on a buy are capitalised into cost basis; fees on a sell are
 * deducted from that sell's realized PnL (spec: realized = (sell - avg) * qty - zyva fee - network fee).
 * Either way every dollar of fees reaches realized PnL exactly once.
 */

export interface PnlFill {
  side: 'buy' | 'sell';
  /** token quantity in base units */
  qty: bigint;
  /** gross USD value of the tokens at execution price (micro-USD) */
  usdMicro: bigint;
  /** Zyva fee in micro-USD */
  feeUsdMicro: bigint;
  /** network/gas in micro-USD */
  gasUsdMicro: bigint;
  /** tokens transferred in from outside Zyva, priced at market at transfer time */
  externalBasis?: boolean;
  blockTime?: string;
}

export interface ClosedPosition {
  realizedPnlUsdMicro: bigint;
  costBasisUsdMicro: bigint;
  win: boolean;
}

export interface PositionState {
  decimals: number;
  qty: bigint;
  /** total USD cost of the qty currently held */
  costBasisUsdMicro: bigint;
  /** lifetime realized PnL for this (wallet, token) */
  realizedPnlUsdMicro: bigint;
  /** peak qty during the current open cycle, for the 1% close rule */
  peakQty: bigint;
  /** realized PnL accumulated in the current cycle */
  cycleRealizedUsdMicro: bigint;
  /** total USD spent buying in the current cycle (cost basis of the position when closed) */
  cycleBoughtUsdMicro: bigint;
  hasExternalBasis: boolean;
  closed: ClosedPosition[];
}

export function emptyPosition(decimals: number): PositionState {
  return {
    decimals,
    qty: 0n,
    costBasisUsdMicro: 0n,
    realizedPnlUsdMicro: 0n,
    peakQty: 0n,
    cycleRealizedUsdMicro: 0n,
    cycleBoughtUsdMicro: 0n,
    hasExternalBasis: false,
    closed: [],
  };
}

/** Returns a NEW state; input is never mutated. */
export function applyFill(prev: PositionState, fill: PnlFill): PositionState {
  if (fill.qty <= 0n) throw new ZyvaError('INVALID_FILL', 'Fill quantity must be positive');
  if (fill.usdMicro < 0n || fill.feeUsdMicro < 0n || fill.gasUsdMicro < 0n) {
    throw new ZyvaError('INVALID_FILL', 'Negative USD amounts are not allowed');
  }
  const s: PositionState = { ...prev, closed: [...prev.closed] };

  if (fill.side === 'buy') {
    const cost = fill.usdMicro + fill.feeUsdMicro + fill.gasUsdMicro;
    s.qty += fill.qty;
    s.costBasisUsdMicro += cost;
    s.cycleBoughtUsdMicro += cost;
    if (s.qty > s.peakQty) s.peakQty = s.qty;
    if (fill.externalBasis) s.hasExternalBasis = true;
    return s;
  }

  if (fill.qty > s.qty) {
    throw new ZyvaError('OVERSOLD', 'Sell quantity exceeds held quantity', 409);
  }
  // cost of the units sold = totalCost * sold / held  (floor; remainder stays in basis)
  const costOut = (s.costBasisUsdMicro * fill.qty) / s.qty;
  const realized = fill.usdMicro - costOut - fill.feeUsdMicro - fill.gasUsdMicro;
  s.qty -= fill.qty;
  s.costBasisUsdMicro -= costOut;
  s.realizedPnlUsdMicro += realized;
  s.cycleRealizedUsdMicro += realized;

  // Closed when holdings fall below 1% of peak size.
  if (s.peakQty > 0n && s.qty * 100n < s.peakQty) {
    s.closed.push({
      realizedPnlUsdMicro: s.cycleRealizedUsdMicro,
      costBasisUsdMicro: s.cycleBoughtUsdMicro,
      win: s.cycleRealizedUsdMicro > 0n,
    });
    // start a fresh cycle; any dust stays held with its own basis
    s.peakQty = s.qty;
    s.cycleRealizedUsdMicro = 0n;
    s.cycleBoughtUsdMicro = s.costBasisUsdMicro;
  }
  return s;
}

export function replay(decimals: number, fills: PnlFill[]): PositionState {
  return fills.reduce(applyFill, emptyPosition(decimals));
}

/** Weighted-average cost per whole token, micro-USD (0 when flat). */
export function avgCostMicro(s: PositionState): bigint {
  if (s.qty === 0n) return 0n;
  return (s.costBasisUsdMicro * 10n ** BigInt(s.decimals)) / s.qty;
}

/**
 * Unrealized PnL = (current price - avg cost) * qty. DISPLAY ONLY: never use for ranking.
 * priceMicroPerToken = micro-USD price of one whole token.
 */
export function unrealizedPnlMicro(s: PositionState, priceMicroPerToken: bigint): bigint {
  if (s.qty === 0n) return 0n;
  const value = (s.qty * priceMicroPerToken) / 10n ** BigInt(s.decimals);
  return value - s.costBasisUsdMicro;
}

export interface TraderStats {
  realizedPnlUsdMicro: bigint;
  closedCount: number;
  wins: number;
  /** 0..1 as basis points (0..10000) to stay integer */
  winRateBps: number;
  /** realized PnL / cost basis of closed positions, in basis points */
  returnBps: number;
}

export function aggregateStats(positions: PositionState[]): TraderStats {
  let realized = 0n;
  let closedCount = 0;
  let wins = 0;
  let closedPnl = 0n;
  let closedBasis = 0n;
  for (const p of positions) {
    realized += p.realizedPnlUsdMicro;
    for (const c of p.closed) {
      closedCount++;
      if (c.win) wins++;
      closedPnl += c.realizedPnlUsdMicro;
      closedBasis += c.costBasisUsdMicro;
    }
  }
  return {
    realizedPnlUsdMicro: realized,
    closedCount,
    wins,
    winRateBps: closedCount === 0 ? 0 : Math.floor((wins * 10_000) / closedCount),
    returnBps: closedBasis === 0n ? 0 : Number((closedPnl * 10_000n) / closedBasis),
  };
}

// ---- (de)serialisation for the positions.state JSONB column (bigint <-> decimal string) ----
export function stateToJson(s: PositionState): unknown {
  return JSON.parse(JSON.stringify(s, (_, v) => (typeof v === 'bigint' ? `${v}n` : v)));
}

export function stateFromJson(j: any, decimals: number): PositionState {
  if (!j) return emptyPosition(decimals);
  const big = (v: string | number | bigint) => (typeof v === 'string' ? BigInt(v.replace(/n$/, '')) : BigInt(v));
  return {
    decimals: j.decimals ?? decimals,
    qty: big(j.qty),
    costBasisUsdMicro: big(j.costBasisUsdMicro),
    realizedPnlUsdMicro: big(j.realizedPnlUsdMicro),
    peakQty: big(j.peakQty),
    cycleRealizedUsdMicro: big(j.cycleRealizedUsdMicro),
    cycleBoughtUsdMicro: big(j.cycleBoughtUsdMicro),
    hasExternalBasis: Boolean(j.hasExternalBasis),
    closed: (j.closed ?? []).map((c: any) => ({
      realizedPnlUsdMicro: big(c.realizedPnlUsdMicro),
      costBasisUsdMicro: big(c.costBasisUsdMicro),
      win: Boolean(c.win),
    })),
  };
}
