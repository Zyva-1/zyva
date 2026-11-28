import { describe, expect, it } from 'vitest';
import {
  aggregateStats,
  applyFill,
  avgCostMicro,
  emptyPosition,
  replay,
  unrealizedPnlMicro,
  type PnlFill,
} from '@/lib/pnl/engine';

const U = 1_000_000n;
const buy = (qty: bigint, usd: bigint, fee = 0n, gas = 0n, ext = false): PnlFill => ({
  side: 'buy', qty, usdMicro: usd * U, feeUsdMicro: fee, gasUsdMicro: gas, externalBasis: ext,
});
const sell = (qty: bigint, usd: bigint, fee = 0n, gas = 0n): PnlFill => ({
  side: 'sell', qty, usdMicro: usd * U, feeUsdMicro: fee, gasUsdMicro: gas,
});

describe('weighted average cost', () => {
  it('averages two buys', () => {
    // 100 tokens @ $1, then 100 tokens @ $3 => avg $2 (decimals 0)
    const s = replay(0, [buy(100n, 100n), buy(100n, 300n)]);
    expect(s.qty).toBe(200n);
    expect(avgCostMicro(s)).toBe(2n * U);
  });
  it('handles decimals', () => {
    // 2 whole tokens (9dp) for $10 => avg $5
    const s = replay(9, [buy(2_000_000_000n, 10n)]);
    expect(avgCostMicro(s)).toBe(5n * U);
  });
  it('flat position has zero avg', () => {
    expect(avgCostMicro(emptyPosition(6))).toBe(0n);
  });
});

describe('realized PnL', () => {
  it('(sell - avg) * qty - fees', () => {
    // buy 100 @ $2 avg, sell 50 for $150 => cost 100, gross +50, minus fee 0.5 and gas 0.1
    const s = replay(0, [buy(100n, 200n), sell(50n, 150n, 500_000n, 100_000n)]);
    expect(s.realizedPnlUsdMicro).toBe(50n * U - 600_000n);
    expect(s.qty).toBe(50n);
    expect(s.costBasisUsdMicro).toBe(100n * U);
  });
  it('buy fees are capitalised into basis', () => {
    const s = replay(0, [buy(100n, 100n, 400_000n, 100_000n)]);
    expect(s.costBasisUsdMicro).toBe(100n * U + 500_000n);
  });
  it('losses are negative', () => {
    const s = replay(0, [buy(10n, 100n), sell(10n, 60n)]);
    expect(s.realizedPnlUsdMicro).toBe(-40n * U);
  });
  it('rejects overselling', () => {
    expect(() => replay(0, [buy(10n, 10n), sell(11n, 10n)])).toThrow(/exceeds/);
  });
  it('rejects bad fills', () => {
    expect(() => applyFill(emptyPosition(0), buy(0n, 1n))).toThrow();
    expect(() => applyFill(emptyPosition(0), { ...buy(1n, 1n), feeUsdMicro: -1n })).toThrow();
  });
  it('does not mutate previous state', () => {
    const a = replay(0, [buy(10n, 10n)]);
    const snapshot = JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
    applyFill(a, sell(5n, 10n));
    expect(JSON.stringify(a, (_, v) => (typeof v === 'bigint' ? v.toString() : v))).toBe(snapshot);
  });
  it('total fees reach realized exactly once across a full round trip', () => {
    // buy $100 + fee 0.5, sell all for $100 with fee 0.4 => realized = -0.9
    const s = replay(0, [buy(100n, 100n, 500_000n), sell(100n, 100n, 400_000n)]);
    expect(s.realizedPnlUsdMicro).toBe(-900_000n);
  });
});

describe('unrealized PnL', () => {
  it('(price - avg) * qty', () => {
    const s = replay(0, [buy(100n, 100n)]);
    expect(unrealizedPnlMicro(s, 2n * U)).toBe(100n * U);
    expect(unrealizedPnlMicro(s, U / 2n)).toBe(-50n * U);
  });
  it('is zero when flat', () => {
    expect(unrealizedPnlMicro(emptyPosition(0), 5n * U)).toBe(0n);
  });
});

describe('closed positions, win rate, return', () => {
  it('closes when holdings fall below 1% of peak', () => {
    const s = replay(0, [buy(1000n, 1000n), sell(995n, 1500n)]); // 5 left = 0.5% of peak
    expect(s.closed).toHaveLength(1);
    expect(s.closed[0].win).toBe(true);
    expect(s.closed[0].costBasisUsdMicro).toBe(1000n * U);
  });
  it('does not close at exactly 1%', () => {
    const s = replay(0, [buy(1000n, 1000n), sell(990n, 1500n)]); // 10 left = 1%
    expect(s.closed).toHaveLength(0);
  });
  it('a losing close is not a win; stats aggregate across tokens', () => {
    const win = replay(0, [buy(100n, 100n), sell(100n, 150n)]);
    const lose = replay(0, [buy(100n, 100n), sell(100n, 60n)]);
    const open = replay(0, [buy(100n, 100n)]);
    const st = aggregateStats([win, lose, open]);
    expect(st.closedCount).toBe(2);
    expect(st.wins).toBe(1);
    expect(st.winRateBps).toBe(5000);
    expect(st.realizedPnlUsdMicro).toBe(10n * U);
    // closed pnl = +50 -40 = 10 over basis 200 => 5%
    expect(st.returnBps).toBe(500);
  });
  it('empty stats', () => {
    const st = aggregateStats([]);
    expect(st.winRateBps).toBe(0);
    expect(st.returnBps).toBe(0);
  });
  it('re-opening after a close starts a new cycle', () => {
    const s = replay(0, [buy(100n, 100n), sell(100n, 120n), buy(50n, 50n), sell(50n, 20n)]);
    expect(s.closed).toHaveLength(2);
    expect(s.closed[0].win).toBe(true);
    expect(s.closed[1].win).toBe(false);
  });
  it('flags external basis', () => {
    expect(replay(0, [buy(1n, 1n, 0n, 0n, true)]).hasExternalBasis).toBe(true);
  });
});

import { stateFromJson, stateToJson } from '@/lib/pnl/engine';
describe('state serialisation', () => {
  it('round-trips through JSON', () => {
    const s = replay(6, [buy(100n, 100n, 1n), sell(100n, 150n, 2n), buy(10n, 10n, 0n, 0n, true)]);
    const back = stateFromJson(JSON.parse(JSON.stringify(stateToJson(s))), 6);
    expect(back).toEqual(s);
  });
  it('null json yields an empty position', () => {
    expect(stateFromJson(null, 9).qty).toBe(0n);
  });
  it('accepts numeric fields', () => {
    const s = stateFromJson({ qty: 5, costBasisUsdMicro: 5, realizedPnlUsdMicro: 0, peakQty: 5, cycleRealizedUsdMicro: 0, cycleBoughtUsdMicro: 5, closed: [] }, 0);
    expect(s.qty).toBe(5n);
    expect(s.decimals).toBe(0);
  });
});
