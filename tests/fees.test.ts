import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCHEDULE,
  buildDisclosure,
  computeFee,
  formatUsdMicro,
  notionalFor,
  parseUsdMicro,
  pickSchedule,
  selectTier,
  splitBuyInput,
  splitSellOutput,
  validateSchedule,
} from '@/lib/fees/engine';
import type { FeeSchedule } from '@/types';

const usd = parseUsdMicro;

describe('parse/format', () => {
  it('parses decimals and pads/truncates', () => {
    expect(usd('50')).toBe(50_000_000n);
    expect(usd('50.5')).toBe(50_500_000n);
    expect(usd('0.1234567')).toBe(123_456n);
    expect(usd(12.5)).toBe(12_500_000n);
  });
  it('rejects junk', () => {
    expect(() => usd('abc')).toThrow();
    expect(() => usd('-1')).toThrow();
  });
  it('formats', () => {
    expect(formatUsdMicro(50_000_000n)).toBe('50.000000');
    expect(formatUsdMicro(-1_500_000n)).toBe('-1.500000');
  });
});

describe('tier boundaries are lower-inclusive', () => {
  const cases: [string, string, number][] = [
    ['5.00', 'T1', 50],
    ['49.999999', 'T1', 50],
    ['50.00', 'T2', 40],
    ['249.999999', 'T2', 40],
    ['250.00', 'T3', 30],
    ['999.999999', 'T3', 30],
    ['1000.00', 'T4', 25],
    ['4999.999999', 'T4', 25],
    ['5000.00', 'T5', 20],
    ['1000000', 'T5', 20],
  ];
  for (const [n, tier, bps] of cases) {
    it(`$${n} -> ${tier} @ ${bps}bps`, () => {
      const t = selectTier(DEFAULT_SCHEDULE, usd(n));
      expect(t.tier).toBe(tier);
      expect(t.rateBps).toBe(bps);
    });
  }
  it('rejects below $5.00 with BELOW_MIN_SIZE', () => {
    try {
      selectTier(DEFAULT_SCHEDULE, usd('4.999999'));
      throw new Error('should have thrown');
    } catch (e: any) {
      expect(e.code).toBe('BELOW_MIN_SIZE');
    }
  });
});

describe('computeFee', () => {
  it('$100 buy of 1 SOL-ish amount pays 0.40%', () => {
    // 1_000_000_000 lamports = 1 SOL spent, notional $100
    const f = computeFee({
      schedule: DEFAULT_SCHEDULE,
      side: 'buy',
      notionalUsdMicro: usd('100'),
      feeBaseAmount: 1_000_000_000n,
      feeAsset: 'SOL',
    });
    expect(f.tier).toBe('T2');
    expect(f.rateBps).toBe(40);
    expect(f.feeAmount).toBe(4_000_000n);
    expect(f.feeUsdMicro).toBe(usd('0.40'));
    expect(f.scheduleVersion).toBe(1);
  });
  it('rounds the token fee up', () => {
    const f = computeFee({
      schedule: DEFAULT_SCHEDULE,
      side: 'buy',
      notionalUsdMicro: usd('10'),
      feeBaseAmount: 1_001n,
      feeAsset: 'USDC',
    });
    // 1001 * 50 / 10000 = 5.005 -> 6
    expect(f.feeAmount).toBe(6n);
  });
  it('rejects non-positive amounts', () => {
    expect(() =>
      computeFee({ schedule: DEFAULT_SCHEDULE, side: 'sell', notionalUsdMicro: usd('10'), feeBaseAmount: 0n, feeAsset: 'SOL' }),
    ).toThrow(/positive/);
  });
  it('is deterministic (pure)', () => {
    const p = {
      schedule: DEFAULT_SCHEDULE,
      side: 'sell' as const,
      notionalUsdMicro: usd('777.77'),
      feeBaseAmount: 5_000_000_000n,
      feeAsset: 'SOL',
    };
    expect(computeFee(p)).toEqual(computeFee(p));
  });
});

describe('notional + splits', () => {
  it('buys use input usd, sells use output usd', () => {
    expect(notionalFor('buy', 100n, 90n)).toBe(100n);
    expect(notionalFor('sell', 100n, 90n)).toBe(90n);
  });
  it('splitBuyInput', () => {
    expect(splitBuyInput(1000n, 4n)).toEqual({ swapIn: 996n, fee: 4n });
    expect(() => splitBuyInput(4n, 4n)).toThrow();
  });
  it('splitSellOutput', () => {
    expect(splitSellOutput(1000n, 4n)).toEqual({ userReceives: 996n, fee: 4n });
    expect(() => splitSellOutput(4n, 5n)).toThrow();
  });
});

describe('schedules', () => {
  it('default schedule validates', () => {
    expect(() => validateSchedule(DEFAULT_SCHEDULE)).not.toThrow();
  });
  it('rejects empty, gap, bad first tier, bad rate, bounded last', () => {
    const base = DEFAULT_SCHEDULE.tiers;
    expect(() => validateSchedule({ ...DEFAULT_SCHEDULE, tiers: [] })).toThrow();
    expect(() =>
      validateSchedule({ ...DEFAULT_SCHEDULE, tiers: [{ ...base[0], minUsd: '1.00' }, ...base.slice(1)] }),
    ).toThrow(/minimum/);
    expect(() =>
      validateSchedule({ ...DEFAULT_SCHEDULE, tiers: [base[0], { ...base[2] }, base[3], base[4]] }),
    ).toThrow(/Gap/);
    expect(() =>
      validateSchedule({ ...DEFAULT_SCHEDULE, tiers: [{ ...base[0], rateBps: 5000 }, ...base.slice(1)] }),
    ).toThrow(/rateBps/);
    expect(() =>
      validateSchedule({ ...DEFAULT_SCHEDULE, tiers: [...base.slice(0, 4), { ...base[4], maxUsd: '9999' }] }),
    ).toThrow(/unbounded/);
    expect(() =>
      validateSchedule({ ...DEFAULT_SCHEDULE, tiers: [{ ...base[0], maxUsd: null }, ...base.slice(1)] }),
    ).toThrow(/unbounded/);
  });
  it('pickSchedule uses effective_from and newest version', () => {
    const v2: FeeSchedule = {
      ...DEFAULT_SCHEDULE,
      version: 2,
      effectiveFrom: '2026-12-01T00:00:00Z',
      tiers: DEFAULT_SCHEDULE.tiers.map((t) => ({ ...t, rateBps: t.rateBps - 5 })),
    };
    expect(pickSchedule([DEFAULT_SCHEDULE, v2], new Date('2026-11-15T00:00:00Z')).version).toBe(1);
    expect(pickSchedule([DEFAULT_SCHEDULE, v2], new Date('2026-12-02T00:00:00Z')).version).toBe(2);
    expect(() => pickSchedule([DEFAULT_SCHEDULE], new Date('2026-01-01T00:00:00Z'))).toThrow();
  });
});

describe('disclosure', () => {
  it('has the four lines', () => {
    const f = computeFee({
      schedule: DEFAULT_SCHEDULE,
      side: 'buy',
      notionalUsdMicro: usd('100'),
      feeBaseAmount: 1_000_000_000n,
      feeAsset: 'SOL',
    });
    const d = buildDisclosure(f, 5000n, '0.12', 100);
    expect(d.zyvaFee.usd).toBe('0.400000');
    expect(d.networkFee.lamports).toBe('5000');
    expect(d.priceImpactPct).toBe('0.12');
    expect(d.maxSlippageBps).toBe(100);
  });
});
