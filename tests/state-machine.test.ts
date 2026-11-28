import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition, isTerminal } from '@/lib/orders/state-machine';
import type { OrderStatus } from '@/types';

const all: OrderStatus[] = ['quoted', 'submitted', 'confirmed', 'finalized', 'rejected', 'failed', 'expired'];
const allowed: [OrderStatus, OrderStatus][] = [
  ['quoted', 'submitted'], ['quoted', 'rejected'], ['quoted', 'expired'],
  ['submitted', 'confirmed'], ['submitted', 'failed'], ['submitted', 'expired'],
  ['confirmed', 'finalized'], ['confirmed', 'failed'],
];

describe('order state machine', () => {
  for (const from of all) {
    for (const to of all) {
      const ok = allowed.some(([a, b]) => a === from && b === to);
      it(`${from} -> ${to} ${ok ? 'allowed' : 'blocked'}`, () => {
        expect(canTransition(from, to)).toBe(ok);
        if (ok) expect(() => assertTransition(from, to)).not.toThrow();
        else expect(() => assertTransition(from, to)).toThrow(/cannot go/);
      });
    }
  }
  it('terminal states', () => {
    expect(isTerminal('finalized')).toBe(true);
    expect(isTerminal('quoted')).toBe(false);
  });
});
