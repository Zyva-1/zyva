import { describe, it, expect, vi, afterEach } from 'vitest';
import { quoteSwap, LIFI_DIAMOND, tokenOn } from '@/lib/chains/swap';

const W = '0x' + '11'.repeat(20);
const mock = (body: any, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, status: ok ? 200 : 404, json: async () => body })));
const base = (over: any = {}) => ({
  tool: 'x', toolDetails: { name: 'Uniswap' },
  estimate: { toAmount: '2000000', toAmountMin: '1990000', fromAmountUSD: '10', toAmountUSD: '9.9', feeCosts: [{ amountUSD: '0.05' }], gasCosts: [{ amountUSD: '0.2' }], executionDuration: 30 },
  transactionRequest: { chainId: 1, to: LIFI_DIAMOND, data: '0xabcd', value: '0x0', from: W, ...over },
});
afterEach(() => vi.unstubAllGlobals());

describe('swap safety', () => {
  const args = { fromChain: 'ethereum', toChain: 'ethereum', fromSymbol: 'USDT', toSymbol: 'USDC', amount: 10_000_000n, wallet: W };
  it('accepts a normal LI.FI route and reads the fee', async () => {
    mock(base());
    const q = await quoteSwap(args);
    expect(q.feeUsd).toBeCloseTo(0.05); expect(q.tx.to).toBe(LIFI_DIAMOND); expect(q.toAmountMin).toBe('1990000');
  });
  it('refuses a route that sends to any other contract', async () => {
    mock(base({ to: '0x' + '22'.repeat(20) }));
    await expect(quoteSwap(args)).rejects.toThrow(/safety check/);
  });
  it('refuses a different network or wallet, or a token swap that also takes the network coin', async () => {
    mock(base({ chainId: 8453 })); await expect(quoteSwap(args)).rejects.toThrow(/different network/);
    mock(base({ from: '0x' + '33'.repeat(20) })); await expect(quoteSwap(args)).rejects.toThrow(/different wallet/);
    mock(base({ value: '0xde0b6b3a7640000' })); await expect(quoteSwap(args)).rejects.toThrow(/more than you entered/);
  });
  it('refuses same coin, unknown coin, unsupported chain', async () => {
    await expect(quoteSwap({ ...args, toSymbol: 'USDT' })).rejects.toThrow(/different coins/);
    expect(() => tokenOn('ethereum', 'NOPE')).toThrow();
    expect(() => tokenOn('solana', 'SOL')).toThrow();
  });
});
