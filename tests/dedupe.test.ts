import { describe, it, expect } from 'vitest';
import { once } from '@/lib/api/dedupe';

describe('once (duplicate guard)', () => {
  it('refuses an identical request sent twice', async () => {
    let runs = 0;
    const go = () => once('u1', 'perps-order', { a: 1 }, async () => { runs++; await new Promise((r) => setTimeout(r, 20)); return 'ok'; });
    const [a, b] = await Promise.allSettled([go(), go()]);
    expect(runs).toBe(1);
    expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected']);
  });
  it('allows a different order and other users', async () => {
    await once('u2', 'perps-order', { a: 1 }, async () => 1);
    await expect(once('u2', 'perps-order', { a: 2 }, async () => 2)).resolves.toBe(2);
    await expect(once('u3', 'perps-order', { a: 1 }, async () => 3)).resolves.toBe(3);
  });
  it('lets a failed attempt be retried straight away', async () => {
    await expect(once('u4', 'x', {}, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    await expect(once('u4', 'x', {}, async () => 'ok')).resolves.toBe('ok');
  });
});
