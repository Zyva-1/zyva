import { describe, expect, it } from 'vitest';
import { holdFor, withinDailyLimit, HOLD_MS } from '@/lib/wallet/withdraw';

describe('withdrawal rules', () => {
  it('first send to a new address is held 24h', () => {
    const now = new Date('2026-11-05T00:00:00Z');
    const h = holdFor(false, now);
    expect(h.held).toBe(true);
    expect(h.releaseAt!.getTime() - now.getTime()).toBe(HOLD_MS);
  });
  it('known address is not held', () => expect(holdFor(true)).toEqual({ held: false, releaseAt: null }));
  it('daily velocity limit', () => {
    expect(withinDailyLimit(4000, 1000, 5000)).toBe(true);
    expect(withinDailyLimit(4000, 1001, 5000)).toBe(false);
  });
});
