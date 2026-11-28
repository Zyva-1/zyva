import type { OrderStatus } from '@/types';
import { ZyvaError } from '@/types';

/**
 * Order states: quoted -> submitted -> confirmed -> finalized
 * plus rejected (pre-sign), failed (on-chain revert), expired (not landed in time).
 * Every transition is persisted with a timestamp (see orders_transitions) for latency metrics.
 */
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  quoted: ['submitted', 'rejected', 'expired'],
  submitted: ['confirmed', 'failed', 'expired'],
  confirmed: ['finalized', 'failed'],
  finalized: [],
  rejected: [],
  failed: [],
  expired: [],
};

export const TERMINAL: OrderStatus[] = ['finalized', 'rejected', 'failed', 'expired'];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw new ZyvaError('INVALID_TRANSITION', `Order cannot go from ${from} to ${to}`, 409);
  }
}

export function isTerminal(s: OrderStatus): boolean {
  return TERMINAL.includes(s);
}
