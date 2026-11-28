import { describe, it, expect, vi, beforeAll } from 'vitest';

vi.mock('@/lib/perps/hl', () => ({
  market: async (coin: string) => ({ coin, asset: 0, szDecimals: 5, maxLeverage: 40, onlyIsolated: false, markPx: 61275.6, midPx: 61275.6, prevDayPx: 60000, change24h: 0.02, fundingHourly: 0.0000125, openInterestUsd: 1e9, dayVolumeUsd: 2e9 }),
}));
vi.mock('@/lib/db', () => ({ one: vi.fn(), query: vi.fn(), pool: vi.fn() }));
vi.mock('@/lib/redis', () => ({ kv: () => ({ incr: async () => 1 }) }));
vi.mock('@/lib/notify', () => ({ notify: vi.fn() }));

beforeAll(() => {
  process.env.PERPS_KEY_SECRET = 'x'.repeat(40);
  process.env.ZYVA_PERPS_BUILDER_ADDRESS = '0x1234567890abcdef1234567890abcdef12345678';
  process.env.ZYVA_PERPS_BUILDER_FEE = '50';
  process.env.PERPS_MAX_LEVERAGE = '10';
});

describe('quoteOrder', () => {
  it('sizes, rounds and caps leverage the way the exchange expects', async () => {
    const { quoteOrder } = await import('@/lib/perps/service');
    const q = await quoteOrder({ coin: 'BTC', isBuy: true, marginUsd: 100, leverage: 25 });
    expect(q.leverage).toBe(10);                                 // app cap
    expect(q.size).toBe(0.01631);                                // 1000 / 61275.6 rounded DOWN to 5 decimals
    expect(q.px).toBe(63114);                                    // 3% through the price, 5 significant figures
    expect(q.notional).toBeCloseTo(0.01631 * 61275.6, 4);
    expect(q.liquidationPx!).toBeLessThan(61275.6);
    expect(q.fees.zyva).toBeCloseTo(q.notional * 0.0005, 6);     // 50 tenths of a bp = 0.05%
  });
  it('shorts liquidate above the price and sell below it', async () => {
    const { quoteOrder } = await import('@/lib/perps/service');
    const q = await quoteOrder({ coin: 'BTC', isBuy: false, marginUsd: 100, leverage: 5 });
    expect(q.liquidationPx!).toBeGreaterThan(61275.6); expect(q.px).toBeLessThan(61275.6);
  });
});

describe('trading key encryption', () => {
  it('round-trips and rejects tampering', async () => {
    const { encryptSecret, decryptSecret } = await import('@/lib/perps/crypto');
    const blob = encryptSecret('0xdeadbeef');
    expect(blob).not.toContain('deadbeef'); expect(decryptSecret(blob)).toBe('0xdeadbeef');
    const [iv, tag, ct] = blob.split('.');
    expect(() => decryptSecret([iv, tag, Buffer.from('tampered!!').toString('base64')].join('.'))).toThrow();
    expect(encryptSecret('0xdeadbeef')).not.toBe(blob);            // fresh IV each time
  });
});
