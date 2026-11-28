import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// Integration test: needs a migrated Postgres. Skipped unless DATABASE_URL is set.
const run = process.env.DATABASE_URL ? describe : describe.skip;

run('follower buy alerts → email + instant NOTIFY', () => {
  let query: any, pool: any, deliverNotifications: any, notifyFollowersOfTrade: any;
  let trader: string, follower: string;
  const sent: any[] = [];
  beforeAll(async () => {
    process.env.RESEND_API_KEY = 'test';
    vi.stubGlobal('fetch', async (_u: string, init: any) => { sent.push(JSON.parse(init.body)); return { ok: true }; });
    ({ query, pool } = await import('@/lib/db'));
    ({ deliverNotifications } = await import('@/lib/notify/deliver'));
    ({ notifyFollowersOfTrade } = await import('@/lib/notify'));
    const mk = async (h: string, email: string) => (await query(`INSERT INTO users (handle,email,privy_did) VALUES ($1,$2,$3) RETURNING id`, [h, email, 'did:' + h]))[0].id;
    trader = await mk('whale', 'w@x.io'); follower = await mk('fan', 'fan@x.io');
    await query('INSERT INTO follows (follower_id, followee_id) VALUES ($1,$2)', [follower, trader]);
  });
  afterAll(async () => { await query('DELETE FROM users WHERE handle IN ($1,$2)', ['whale', 'fan']); await pool().end(); });

  it('NOTIFY fires on insert', async () => {
    const c = await pool().connect(); const got: string[] = [];
    c.on('notification', (m: any) => got.push(m.payload)); await c.query('LISTEN zyva_notif');
    await notifyFollowersOfTrade(pool(), trader, { handle: 'whale', kind: 'buy', symbol: 'WIF', mint: 'M', usd: '500' });
    await new Promise((r) => setTimeout(r, 200)); c.release();
    expect(got.length).toBe(1);
  });
  it('emails once per trader inside the throttle window, push path unaffected', async () => {
    await notifyFollowersOfTrade(pool(), trader, { handle: 'whale', kind: 'buy', symbol: 'BONK', mint: 'M2', usd: '300' });
    await deliverNotifications();
    expect(sent.filter((s) => s.to === 'fan@x.io').length).toBe(1);
    const rows = await query('SELECT delivered_at FROM notifications WHERE user_id=$1', [follower]);
    expect(rows.every((r: any) => r.delivered_at)).toBe(true);
  });
});
