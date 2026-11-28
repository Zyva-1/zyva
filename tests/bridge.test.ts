import { describe, expect, it } from 'vitest';
import { canBridge, sourceOf } from '@/lib/chains/bridge';

describe('bridge withdrawals', () => {
  it('only carries stablecoins from Solana to Ethereum-style networks', () => {
    expect(canBridge('bsc', 'USDT')).toBe(true);
    expect(canBridge('ethereum', 'USDC')).toBe(true);
    expect(canBridge('bsc', 'SOL')).toBe(false);
    expect(canBridge('tron', 'USDT')).toBe(false);
    expect(canBridge('solana', 'USDT')).toBe(false);
  });
  it('the Solana side uses 6 decimals even when the destination coin uses 18', () => {
    expect(sourceOf('USDT').decimals).toBe(6);
  });
});
