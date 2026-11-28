import { describe, it, expect } from 'vitest';
import { exportPhase, windowFor } from '@/lib/wallet/keyexport';

describe('key export phases', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const w = windowFor(now, 24);
  it('hold is 24h then a 24h claim window', () => {
    expect(w.readyAt.toISOString()).toBe('2026-01-02T00:00:00.000Z');
    expect(w.expiresAt.toISOString()).toBe('2026-01-03T00:00:00.000Z');
  });
  it('none / waiting / ready / expired', () => {
    expect(exportPhase(null, now)).toBe('none');
    expect(exportPhase({ ready_at: w.readyAt, expires_at: w.expiresAt }, now)).toBe('waiting');
    expect(exportPhase({ ready_at: w.readyAt, expires_at: w.expiresAt }, new Date('2026-01-02T05:00:00Z'))).toBe('ready');
    expect(exportPhase({ ready_at: w.readyAt, expires_at: w.expiresAt }, new Date('2026-01-03T00:00:01Z'))).toBe('none');
  });
});
