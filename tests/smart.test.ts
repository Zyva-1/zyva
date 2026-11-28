import { describe, it, expect } from 'vitest';
import { isSignal } from '@/lib/smart/signal';
import { parseHeliusBuys } from '@/lib/smart/helius';

const W = 'WalletAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const TOKEN = 'TokenMint1111111111111111111111111111111111';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const tx = (o: any = {}) => ({ signature: 's1', timestamp: 1700000000, type: 'SWAP', feePayer: W, tokenTransfers: [{ fromUserAccount: W, toUserAccount: 'pool', mint: USDC, tokenAmount: 200 }, { fromUserAccount: 'pool', toUserAccount: W, mint: TOKEN, tokenAmount: 5000 }], nativeTransfers: [], ...o });

describe('smart money', () => {
  it('needs distinct wallets of enough size', () => {
    expect(isSignal([{ wallet: 'a', usd: 100 }, { wallet: 'a', usd: 100 }], 2, 50)).toBe(false);   // same wallet twice is not two wallets
    expect(isSignal([{ wallet: 'a', usd: 100 }, { wallet: 'b', usd: 20 }], 2, 50)).toBe(false);    // too small
    expect(isSignal([{ wallet: 'a', usd: 100 }, { wallet: 'b', usd: 60 }], 2, 50)).toBe(true);
  });
  it('reads a buy paid in a stablecoin', () => {
    const b = parseHeliusBuys([tx()], new Set([W]), 150);
    expect(b).toHaveLength(1); expect(b[0]).toMatchObject({ wallet: W, mint: TOKEN, usd: 200, sig: 's1' });
  });
  it('prices a SOL-paid buy and ignores untracked wallets, sells and failed txs', () => {
    const sol = tx({ tokenTransfers: [{ fromUserAccount: 'pool', toUserAccount: W, mint: TOKEN, tokenAmount: 9 }], nativeTransfers: [{ fromUserAccount: W, toUserAccount: 'pool', amount: 2e9 }] });
    expect(parseHeliusBuys([sol], new Set([W]), 150)[0].usd).toBe(300);
    expect(parseHeliusBuys([tx()], new Set(['other']), 150)).toHaveLength(0);
    expect(parseHeliusBuys([tx({ tokenTransfers: [{ fromUserAccount: W, toUserAccount: 'pool', mint: TOKEN, tokenAmount: 5 }, { fromUserAccount: 'pool', toUserAccount: W, mint: USDC, tokenAmount: 90 }] })], new Set([W]), 150)).toHaveLength(0);
    expect(parseHeliusBuys([tx({ transactionError: {} })], new Set([W]), 150)).toHaveLength(0);
    expect(parseHeliusBuys('garbage' as any, new Set([W]), 150)).toHaveLength(0);
  });
});
