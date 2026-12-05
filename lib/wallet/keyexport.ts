export const HOLD_HOURS = () => Number(process.env.KEY_EXPORT_HOLD_HOURS ?? 0);
export const CLAIM_WINDOW_HOURS = 24;

export type ExportPhase = 'none' | 'waiting' | 'ready';

/** Pure: where a pending request stands. Past expires_at it is treated as gone (the user must start again). */
export function exportPhase(r: { ready_at: Date | string; expires_at: Date | string } | null, now = new Date()): ExportPhase {
  if (!r) return 'none';
  if (now >= new Date(r.expires_at)) return 'none';
  return now >= new Date(r.ready_at) ? 'ready' : 'waiting';
}

export function windowFor(now = new Date(), holdH = HOLD_HOURS()) {
  const ready = new Date(now.getTime() + holdH * 3600_000 - (holdH === 0 ? 5_000 : 0)); // no hold: ready right away (5s back so server clocks never disagree)
  return { readyAt: ready, expiresAt: new Date(ready.getTime() + CLAIM_WINDOW_HOURS * 3600_000) };
}
