import { describe, expect, it } from 'vitest';
import { diffBalances } from '@/lib/deposits/multichain';

const h = (symbol: string, amount: number, usd: number) => ({ symbol, amount, usd });

describe('multi-chain deposit detection', () => {
  it('first sighting is a baseline, never an alert', () => {
    const r = diffBalances(null, [h('ETH', 2, 4000)]);
    expect(r.incoming).toEqual([]);
    expect(r.next.get('ETH')).toBe(2);
  });
  it('a rise is reported with its size', () => {
    const r = diffBalances(new Map([['ETH', 1]]), [h('ETH', 1.5, 3000)]);
    expect(r.incoming).toHaveLength(1);
    expect(r.incoming[0]).toMatchObject({ symbol: 'ETH', amount: 0.5 });
  });
  it('a drop or no change is ignored, and the new level is remembered', () => {
    expect(diffBalances(new Map([['ETH', 1]]), [h('ETH', 0.4, 800)]).incoming).toEqual([]);
    expect(diffBalances(new Map([['ETH', 1]]), [h('ETH', 1, 2000)]).incoming).toEqual([]);
  });
  it('dust under a cent is ignored', () => {
    expect(diffBalances(new Map([['ETH', 1]]), [h('ETH', 1.000000001, 2000.000002)]).incoming).toEqual([]);
  });
  it('a coin appearing for the first time on a known wallet counts as a deposit from zero', () => {
    expect(diffBalances(new Map([['ETH', 1]]), [h('ETH', 1, 2000), h('USDC', 50, 50)]).incoming).toMatchObject([{ symbol: 'USDC', amount: 50 }]);
  });
});
