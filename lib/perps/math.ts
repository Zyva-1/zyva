/** Pure perp maths: sizing, fees, liquidation. Mirrors Hyperliquid's published rules so the preview matches what happens. */

/** Hyperliquid's base-tier perp fees. Real fees can be lower at higher volume tiers; the preview is a close upper estimate. */
export const TAKER_FEE = 0.00045;   // 0.045%
export const MIN_ORDER_USD = 10;

export interface Sizing { notional: number; size: number; margin: number }

/** From what the user puts in (margin) and the leverage they choose, work out the position. Size is in coin units (rounded by the caller). */
export function sizing(marginUsd: number, leverage: number, price: number): Sizing {
  const notional = marginUsd * leverage;
  return { notional, size: price > 0 ? notional / price : 0, margin: marginUsd };
}

/** Fee on the order: Hyperliquid taker fee plus Zyva's builder fee (given in tenths of a basis point). */
export function estimateFees(notional: number, builderFeeTenthsBp: number) {
  const hl = notional * TAKER_FEE;
  const zyva = notional * (builderFeeTenthsBp / 100000);   // tenths of a bp -> fraction: 10 = 1bp = 0.0001
  return { hl, zyva, total: hl + zyva };
}

/**
 * Estimated liquidation price for an isolated position (Hyperliquid: maintenance margin is half the initial margin at the asset's max leverage).
 *   liq = entry - side * margin / size / (1 - l * side), with l = 1 / maintenanceLeverage and maintenanceLeverage = 2 * maxLeverage.
 * Returns null when the position cannot be liquidated by price (very low leverage short side can go negative).
 */
export function liquidationPrice(entry: number, size: number, isLong: boolean, marginUsd: number, assetMaxLeverage: number): number | null {
  if (!(entry > 0) || !(size > 0) || !(marginUsd > 0)) return null;
  const side = isLong ? 1 : -1;
  const l = 1 / (2 * assetMaxLeverage);
  const px = entry - (side * marginUsd) / size / (1 - l * side);
  return px > 0 && Number.isFinite(px) ? px : null;
}

export const pnl = (entry: number, mark: number, szi: number) => (mark - entry) * szi;
/** How far the mark is from liquidation, as a share of the mark (0.1 = 10% away). Negative never happens: it would already be liquidated. */
export function distanceToLiq(mark: number, liq: number | null, isLong: boolean): number | null {
  if (liq == null || !(mark > 0)) return null;
  return isLong ? (mark - liq) / mark : (liq - mark) / mark;
}
export function capLeverage(requested: number, assetMax: number, appMax: number): number {
  return Math.max(1, Math.min(Math.floor(requested), assetMax, appMax));
}
/** The loss (as a share of margin) if the price moves against the position by `pct`. Leverage makes it bigger. */
export const lossOnMove = (leverage: number, pct: number) => Math.min(1, leverage * pct);
