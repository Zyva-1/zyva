import { describe, expect, it } from 'vitest';
import { buyBlocker, MIN_BUY_LIQUIDITY_USD, type Security } from '@/lib/chains/evm-trade';

const sec = (o: Partial<Security> = {}): Security => ({ checked: true, honeypot: false, cannotSell: false, buyTax: 0, sellTax: 0, notes: [], ...o });
const pair = (o: any = {}) => ({ mint: '0x' + 'a'.repeat(40), symbol: 'PEPE', name: 'Pepe', liquidityUsd: 250_000, chain: 'base', ...o }) as any;

describe('buyBlocker (which coins on Base / Ethereum / BNB Chain may be bought)', () => {
  it('allows a normal coin with real liquidity', () => expect(buyBlocker(pair(), sec())).toBeNull());
  it('blocks when there is no market', () => expect(buyBlocker(null, sec())).toMatch(/market/));
  it('blocks thin pools, in plain words', () => expect(buyBlocker(pair({ liquidityUsd: MIN_BUY_LIQUIDITY_USD - 1 }), sec())).toMatch(/very little money/));
  it('blocks honeypots (cannot sell)', () => { expect(buyBlocker(pair(), sec({ honeypot: true }))).toMatch(/trap/); expect(buyBlocker(pair(), sec({ cannotSell: true }))).toMatch(/trap/); });
  it('blocks huge taxes but allows small ones', () => { expect(buyBlocker(pair(), sec({ sellTax: 0.4 }))).toMatch(/40%/); expect(buyBlocker(pair(), sec({ buyTax: 0.03, sellTax: 0.03 }))).toBeNull(); });
  it('blocks wrapped / bridged coins', () => expect(buyBlocker(pair({ symbol: 'WETH', name: 'Wrapped Ether' }), sec())).toMatch(/wrapped/i));
  it('still allows buying when the scam check could not run (not checked)', () => expect(buyBlocker(pair(), sec({ checked: false }))).toBeNull());
});
