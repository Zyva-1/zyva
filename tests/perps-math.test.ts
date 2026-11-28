import { describe, it, expect } from 'vitest';
import { sizing, estimateFees, liquidationPrice, distanceToLiq, capLeverage, pnl, lossOnMove } from '@/lib/perps/math';

describe('perp maths', () => {
  it('sizes a position from margin and leverage', () => {
    const s = sizing(100, 10, 50_000);
    expect(s.notional).toBe(1000); expect(s.size).toBeCloseTo(0.02);
  });
  it('adds Hyperliquid and Zyva fees', () => {
    const f = estimateFees(1000, 50);   // 50 tenths of a bp = 0.05%
    expect(f.hl).toBeCloseTo(0.45); expect(f.zyva).toBeCloseTo(0.5); expect(f.total).toBeCloseTo(0.95);
  });
  it('long liquidates below entry, short above, and higher leverage is closer', () => {
    const long10 = liquidationPrice(100, 10, true, 100, 40)!;      // $1000 notional, $100 margin
    const long20 = liquidationPrice(100, 10, true, 50, 40)!;
    const short10 = liquidationPrice(100, 10, false, 100, 40)!;
    expect(long10).toBeLessThan(100); expect(short10).toBeGreaterThan(100); expect(long20).toBeGreaterThan(long10);
    expect(long10).toBeCloseTo(100 - 10 / (1 - 1 / 80), 6);         // the published formula
  });
  it('matches the documented formula for a 40x asset at 10x', () => {
    // margin 10% of notional, maintenance 1.25%: liq about 8.9% away for a long
    const liq = liquidationPrice(100, 1, true, 10, 40)!;
    expect(liq).toBeCloseTo(100 - 10 / (1 - 0.0125), 6);
    expect(distanceToLiq(100, liq, true)!).toBeGreaterThan(0.08);
  });
  it('rejects nonsense inputs', () => { expect(liquidationPrice(0, 1, true, 10, 40)).toBeNull(); expect(liquidationPrice(100, 0, true, 10, 40)).toBeNull(); });
  it('caps leverage at the asset and the app limit', () => { expect(capLeverage(25, 50, 10)).toBe(10); expect(capLeverage(25, 5, 10)).toBe(5); expect(capLeverage(0, 50, 10)).toBe(1); });
  it('pnl and loss on move', () => { expect(pnl(100, 110, 2)).toBe(20); expect(pnl(100, 110, -2)).toBe(-20); expect(lossOnMove(10, 0.05)).toBeCloseTo(0.5); expect(lossOnMove(10, 0.2)).toBe(1); });
});
