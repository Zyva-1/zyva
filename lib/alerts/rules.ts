import { ZyvaError } from '@/types';

export type AlertKind = 'price_above' | 'price_below' | 'pct_move' | 'mcap_above' | 'mcap_below';
export const ALERT_KINDS: AlertKind[] = ['price_above', 'price_below', 'pct_move', 'mcap_above', 'mcap_below'];
export const WINDOWS = [5, 60, 1440] as const;
export const MAX_ACTIVE_ALERTS = 50;
export const ALERT_EXPIRY_DAYS = 90;

export interface AlertRule { kind: AlertKind; target: number; basePrice?: number | null }
export interface Snapshot { price: number; marketCap: number | null }

/** Has this alert's condition been met by the latest price / market cap? */
export function alertReached(r: AlertRule, s: Snapshot): boolean {
  switch (r.kind) {
    case 'price_above': return s.price >= r.target;
    case 'price_below': return s.price <= r.target;
    case 'mcap_above': return s.marketCap != null && s.marketCap >= r.target;
    case 'mcap_below': return s.marketCap != null && s.marketCap <= r.target;
    case 'pct_move': {
      const b = r.basePrice;
      if (!b || b <= 0) return false;
      return Math.abs((s.price - b) / b) * 100 >= r.target;
    }
  }
}

/** A target that is already true would fire instantly: refuse with a clear message. */
export function validateAlert(kind: AlertKind, target: number, windowMin: number | undefined, s: Snapshot): void {
  if (!ALERT_KINDS.includes(kind)) throw new ZyvaError('VALIDATION_ERROR', 'Unknown alert type', 422);
  if (!(target > 0) || !Number.isFinite(target)) throw new ZyvaError('VALIDATION_ERROR', 'Enter a number above 0', 422);
  if (kind === 'pct_move') {
    if (target > 1000) throw new ZyvaError('VALIDATION_ERROR', 'Choose a move of 1000% or less', 422);
    if (!windowMin || !(WINDOWS as readonly number[]).includes(windowMin)) throw new ZyvaError('VALIDATION_ERROR', 'Choose 5 minutes, 1 hour or 24 hours', 422);
    return;
  }
  if (kind.startsWith('mcap') && s.marketCap == null) throw new ZyvaError('VALIDATION_ERROR', 'Market cap is not available for this token', 422);
  if (alertReached({ kind, target }, s)) {
    const word = kind.startsWith('mcap') ? 'market cap' : 'price';
    throw new ZyvaError('VALIDATION_ERROR', kind.endsWith('above') ? `That ${word} is already below the current one. Set a higher number.` : `That ${word} is already above the current one. Set a lower number.`, 422);
  }
}
