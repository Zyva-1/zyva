import { describe, it, expect } from 'vitest';
import vec from './fixtures/hl-vectors.json';
import { signL1, signUserAction, orderAction, floatToWire, roundPx, roundSz, userAction, userTypedData, type UserActionType } from '@/lib/perps/wire';

const PK = vec.pk as `0x${string}`;

describe('Hyperliquid signing matches the official Python SDK byte for byte', () => {
  for (const c of vec.cases) {
    it(`${c.kind}: ${c.name}`, async () => {
      const sig = c.kind === 'l1' ? await signL1(PK, c.action, (c as any).nonce, true) : await signUserAction(PK, c.name as UserActionType, c.action as any);
      expect(BigInt(sig.r)).toBe(BigInt(c.sig.r));   // the SDK drops leading zeros; same number
      expect(BigInt(sig.s)).toBe(BigInt(c.sig.s));
      expect(sig.v).toBe(c.sig.v);
    });
  }
  it('builds the same order action the SDK builds', () => {
    const a = orderAction([
      { asset: 3, isBuy: true, px: 61275, sz: 0.0123, reduceOnly: false, type: { limit: { tif: 'Ioc' } } },
      { asset: 5, isBuy: false, px: 172.48, sz: 12.5, reduceOnly: true, type: { limit: { tif: 'Ioc' } } },
    ], { address: '0x1234567890ABCDEF1234567890abcdef12345678', fee: 50 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(vec.cases[0].action));
  });
  it('user typed data carries the same fields the SDK signs', () => {
    const act = userAction('withdraw3', true, { destination: '0x1234567890abcdef1234567890abcdef12345678', amount: '25.5', time: 1700000001000 });
    const td = userTypedData('withdraw3', act);
    expect(td.primaryType).toBe('HyperliquidTransaction:Withdraw');
    expect(td.domain.chainId).toBe(0x66eee);
    expect(td.message).toMatchObject({ hyperliquidChain: 'Mainnet', amount: '25.5', time: 1700000001000 });
  });
});

describe('number formatting', () => {
  it('strips trailing zeros and never uses exponents', () => {
    expect(floatToWire(61275)).toBe('61275'); expect(floatToWire(0.0123)).toBe('0.0123'); expect(floatToWire(12.5)).toBe('12.5'); expect(floatToWire(1e-7)).toBe('0.0000001'); expect(floatToWire(-0)).toBe('0');
  });
  it('rounds prices to 5 significant figures and the coin’s decimals', () => {
    expect(roundPx(61275.6789, 5)).toBe(61276);      // BTC: 5 sig figs, at most 1 decimal
    expect(roundPx(172.4837, 2)).toBe(172.48);        // SOL
    expect(roundPx(0.0000281234, 0)).toBe(0.000028);  // tiny coins: 6 decimals max
  });
  it('rounds sizes down to the lot size', () => {
    expect(roundSz(0.012399, 4)).toBe(0.0123); expect(roundSz(12.999, 0)).toBe(12);
  });
});
