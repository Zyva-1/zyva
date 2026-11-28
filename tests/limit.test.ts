import { describe, expect, it } from 'vitest';
import { quoteWithinLimit, reached, sideOf, validateTarget, defaultSlippageBps } from '@/lib/limit/rules';

describe('limit order rules', () => {
  it('buys and stop losses fire when the price falls to the target; sells and take profits when it rises', () => {
    expect(reached('limit_buy', 139, 140)).toBe(true);
    expect(reached('limit_buy', 141, 140)).toBe(false);
    expect(reached('stop_loss', 90, 100)).toBe(true);
    expect(reached('stop_loss', 101, 100)).toBe(false);
    expect(reached('take_profit', 200, 200)).toBe(true);
    expect(reached('limit_sell', 199.9, 200)).toBe(false);
  });
  it('refuses a target that would fire immediately', () => {
    expect(() => validateTarget('limit_buy', 150, 150)).toThrow(/Use Buy/);
    expect(() => validateTarget('limit_buy', 150, 160)).toThrow();
    expect(() => validateTarget('take_profit', 150, 140)).toThrow(/above/);
    expect(() => validateTarget('stop_loss', 150, 160)).toThrow(/below/);
    expect(() => validateTarget('limit_sell', 150, 0)).toThrow();
    expect(() => validateTarget('limit_buy', 150, 140)).not.toThrow();
    expect(() => validateTarget('stop_loss', 150, 120)).not.toThrow();
  });
  it('only buys and limit sells use the sell side correctly', () => {
    expect(sideOf('limit_buy')).toBe('buy');
    for (const k of ['limit_sell', 'take_profit', 'stop_loss'] as const) expect(sideOf(k)).toBe('sell');
  });
  it('does not fill a limit order at a clearly worse price, but a stop loss always goes through', () => {
    expect(quoteWithinLimit('limit_buy', 140.5, 140, 100)).toBe(true);   // within slippage + fee
    expect(quoteWithinLimit('limit_buy', 146, 140, 100)).toBe(false);
    expect(quoteWithinLimit('take_profit', 199, 200, 200)).toBe(true);
    expect(quoteWithinLimit('take_profit', 190, 200, 200)).toBe(false);
    expect(quoteWithinLimit('stop_loss', 50, 100, 500)).toBe(true);
  });
  it('stop losses get the widest slippage so they can exit in a fast drop', () => {
    expect(defaultSlippageBps('stop_loss')).toBeGreaterThan(defaultSlippageBps('limit_buy'));
  });
});
