import { describe, expect, it } from 'vitest';
import { alertReached, validateAlert } from '@/lib/alerts/rules';

const snap = { price: 100, marketCap: 1_000_000 };
describe('price alert rules', () => {
  it('fires on price above / below', () => {
    expect(alertReached({ kind: 'price_above', target: 100 }, snap)).toBe(true);
    expect(alertReached({ kind: 'price_above', target: 101 }, snap)).toBe(false);
    expect(alertReached({ kind: 'price_below', target: 100 }, snap)).toBe(true);
    expect(alertReached({ kind: 'price_below', target: 99 }, snap)).toBe(false);
  });
  it('fires on market cap, never when market cap is unknown', () => {
    expect(alertReached({ kind: 'mcap_above', target: 900_000 }, snap)).toBe(true);
    expect(alertReached({ kind: 'mcap_below', target: 900_000 }, snap)).toBe(false);
    expect(alertReached({ kind: 'mcap_above', target: 1 }, { price: 1, marketCap: null })).toBe(false);
  });
  it('fires on a % move in either direction from the base price', () => {
    expect(alertReached({ kind: 'pct_move', target: 10, basePrice: 90 }, snap)).toBe(true);   // +11%
    expect(alertReached({ kind: 'pct_move', target: 10, basePrice: 115 }, snap)).toBe(true);  // -13%
    expect(alertReached({ kind: 'pct_move', target: 10, basePrice: 95 }, snap)).toBe(false);  // +5%
    expect(alertReached({ kind: 'pct_move', target: 10, basePrice: null }, snap)).toBe(false);
  });
  it('refuses targets already met, bad numbers and bad windows', () => {
    expect(() => validateAlert('price_above', 90, undefined, snap)).toThrow(/higher/);
    expect(() => validateAlert('price_below', 110, undefined, snap)).toThrow(/lower/);
    expect(() => validateAlert('price_above', 0, undefined, snap)).toThrow();
    expect(() => validateAlert('mcap_above', 5, undefined, { price: 1, marketCap: null })).toThrow(/not available/);
    expect(() => validateAlert('pct_move', 10, 7, snap)).toThrow(/5 minutes/);
    expect(() => validateAlert('pct_move', 5000, 60, snap)).toThrow();
    expect(() => validateAlert('pct_move', 10, 60, snap)).not.toThrow();
    expect(() => validateAlert('price_above', 150, undefined, snap)).not.toThrow();
  });
});
