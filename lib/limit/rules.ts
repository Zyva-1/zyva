import { ZyvaError } from '@/types';

export type LimitKind = 'limit_buy' | 'limit_sell' | 'take_profit' | 'stop_loss';
export const KINDS: LimitKind[] = ['limit_buy', 'limit_sell', 'take_profit', 'stop_loss'];
export const sideOf = (k: LimitKind): 'buy' | 'sell' => (k === 'limit_buy' ? 'buy' : 'sell');
export const MAX_ACTIVE_PER_USER = 20;
export const DEFAULT_EXPIRY_DAYS = 30;

/** Default allowed slippage: a stop loss must get out even in a fast drop; the others protect the price. */
export const defaultSlippageBps = (k: LimitKind) => (k === 'stop_loss' ? 500 : k === 'take_profit' ? 200 : 100);

/** Has the market reached the trigger? Buys and stop losses fire when the price falls to the target; the others when it rises to it. */
export function reached(kind: LimitKind, price: number, target: number): boolean {
  return kind === 'limit_buy' || kind === 'stop_loss' ? price <= target : price >= target;
}

/** A target on the wrong side of the current price would fire immediately: refuse it with a clear message. */
export function validateTarget(kind: LimitKind, current: number, target: number): void {
  if (!(target > 0) || !Number.isFinite(target)) throw new ZyvaError('VALIDATION_ERROR', 'Enter a price above 0', 422);
  if (reached(kind, current, target)) {
    const msg: Record<LimitKind, string> = {
      limit_buy: 'Your buy price is at or above the current price. Use Buy to buy now, or set a lower price.',
      limit_sell: 'Your sell price is at or below the current price. Use Sell to sell now, or set a higher price.',
      take_profit: 'Take profit must be above the current price.',
      stop_loss: 'Stop loss must be below the current price.',
    };
    throw new ZyvaError('PRICE_ALREADY_REACHED', msg[kind], 422);
  }
}

/**
 * When the trigger fired, the real quote can be a bit worse than the trigger price (the market moves in the seconds between).
 * Limit buys/sells/take profits are only filled within the user's slippage (+1% for Zyva's fee); a stop loss always goes through.
 * priceUsd = what the quote works out to per whole token.
 */
export function quoteWithinLimit(kind: LimitKind, quotedPriceUsd: number, target: number, slippageBps: number): boolean {
  if (kind === 'stop_loss') return true;
  const tol = (slippageBps + 100) / 10_000;
  return kind === 'limit_buy' ? quotedPriceUsd <= target * (1 + tol) : quotedPriceUsd >= target * (1 - tol);
}

/** Errors that will not fix themselves: fail the order and tell the user instead of retrying. */
export const PERMANENT = new Set(['INSUFFICIENT_BALANCE', 'TOKEN_BLOCKED', 'WALLET_NOT_READY', 'INVALID_AMOUNT', 'VALIDATION_ERROR', 'TOKEN_NOT_FOUND', 'AMOUNT_TOO_SMALL', 'BELOW_MIN_SIZE', 'RISK_REJECTED', 'POLICY_VIOLATION']);
export const MAX_ATTEMPTS = 5;
