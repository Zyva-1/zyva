import { describe, expect, it } from 'vitest';
import { fromBaseUnits, toBaseUnits } from '@/lib/units';

describe('units', () => {
  it('toBaseUnits', () => {
    expect(toBaseUnits('0.5', 9)).toBe(500_000_000n);
    expect(toBaseUnits('1', 6)).toBe(1_000_000n);
    expect(toBaseUnits('0.000001', 6)).toBe(1n);
    expect(() => toBaseUnits('0.0000001', 6)).toThrow();
    expect(() => toBaseUnits('-1', 6)).toThrow();
    expect(() => toBaseUnits('x', 6)).toThrow();
  });
  it('fromBaseUnits', () => {
    expect(fromBaseUnits(500_000_000n, 9)).toBe('0.5');
    expect(fromBaseUnits(1_000_000n, 6)).toBe('1');
    expect(fromBaseUnits(-1_500_000n, 6)).toBe('-1.5');
    expect(fromBaseUnits(0n, 6)).toBe('0');
  });
});
