import { describe, it, expect } from 'vitest';
import { opReturnScript } from '@/lib/chains/send/utxo';
import { checkMemo } from '@/lib/chains/thor';

describe('thor swaps', () => {
  it('builds OP_RETURN notes and refuses oversized ones', () => {
    const s = opReturnScript('=:ETH.ETH:0xabc');
    expect(s[0]).toBe(0x6a);
    expect(() => opReturnScript('x'.repeat(200))).toThrow();
  });
  it('requires the memo to pay out to the user\'s own address', () => {
    expect(() => checkMemo('=:ETH.ETH:0xabc:100', '0xdef', 80)).toThrow();
    expect(() => checkMemo('=:ETH.ETH:0xabc:100', '0xabc', 80)).not.toThrow();
  });
});
