import { ZyvaError } from '@/types';

/** "0.5" + 9 decimals -> 500000000n. Rejects over-precision and junk. */
export function toBaseUnits(value: string, decimals: number): bigint {
  const s = value.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new ZyvaError('INVALID_AMOUNT', 'Invalid amount', 400);
  const [w, f = ''] = s.split('.');
  if (f.length > decimals) throw new ZyvaError('INVALID_AMOUNT', `Max ${decimals} decimal places`, 400);
  return BigInt(w) * 10n ** BigInt(decimals) + BigInt((f + '0'.repeat(decimals)).slice(0, decimals) || '0');
}

export function fromBaseUnits(amount: bigint, decimals: number): string {
  const neg = amount < 0n;
  const a = neg ? -amount : amount;
  const base = 10n ** BigInt(decimals);
  const w = a / base;
  const f = (a % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${w}${f ? '.' + f : ''}`;
}
