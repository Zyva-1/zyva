import { describe as d, it, expect } from 'vitest';
import { describe, prefFor } from '@/lib/notify';

d('notification copy and preference mapping', () => {
  it('maps kinds to the preference that gates them', () => {
    expect(prefFor('trade.confirmed')).toBe('trade_fills');
    expect(prefFor('deposit.completed')).toBe('money_moves');
    expect(prefFor('follower.new')).toBe('new_followers');
    expect(prefFor('followed.trade')).toBe('followed_trades');
    expect(prefFor('announcement')).toBeNull();
  });
  it('describes a followed trade with a link to the token', () => {
    const x = describe('followed.trade', { handle: 'alice', kind: 'new_position', symbol: 'BONK', mint: 'MINT1', usd: '123.4' });
    expect(x.title).toBe('@alice made a move');
    expect(x.body).toContain('BONK');
    expect(x.url).toBe('/trade/MINT1');
  });
  it('flags unsupported deposits', () => {
    expect(describe('deposit.completed', { asset: 'X', supported: false }).body).toMatch(/unsupported/i);
  });
  it('falls back safely for unknown kinds', () => {
    expect(describe('weird', {}).url).toBe('/home');
  });
});

d('followed trader exits', () => {
  it('tells followers when a trader closes or sells, with the PnL', () => {
    const d = describe('followed.trade', { handle: 'ann', kind: 'closed_position', symbol: 'WIF', usd: '250', pnlUsd: '40.5', mint: 'M' });
    expect(d.title).toMatch(/exiting WIF/);
    expect(d.body).toMatch(/closed WIF/);
    expect(d.body).toMatch(/\+\$41 PnL/);
  });
  it('still says opened for an entry', () => {
    expect(describe('followed.trade', { handle: 'ann', kind: 'new_position', symbol: 'WIF', usd: '60' }).body).toMatch(/opened WIF/);
  });
});
