import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// Integration test: needs a migrated Postgres. Skipped unless DATABASE_URL is set.
const run = process.env.DATABASE_URL ? describe : describe.skip;

run('smart money against a real database', () => {
  let query: any, pool: any, rec: any, active: any;
  const tag = Date.now().toString(36);
  const mint = 'SMARTMINT' + tag;
  const users: string[] = [];
  beforeAll(async () => {
    ({ query, pool } = await import('@/lib/db'));
    ({ recordSmartBuy: rec, activeSignals: active } = await import('@/lib/smart/signal'));
    for (let i = 0; i < 3; i++) users.push((await query(`INSERT INTO users (handle,email,privy_did) VALUES ($1,$2,$3) RETURNING id`, [`sm${i}${tag}`, `s${i}@x.io`, `did:sm${i}${tag}`]))[0].id);
    await query(`INSERT INTO notification_prefs (user_id, smart_money) VALUES ($1,false)`, [users[2]]);   // this one opted out
  });
  afterAll(async () => { await pool().end(); });

  it('one wallet alone is not a signal', async () => {
    expect(await rec({ wallet: 'wA' + tag, label: 'A', mint, symbol: 'SM', usd: 100, sig: 'sig1' + tag })).toBe(false);
  });
  it('ignores a repeated transaction and tiny buys', async () => {
    expect(await rec({ wallet: 'wA' + tag, mint, symbol: 'SM', usd: 100, sig: 'sig1' + tag })).toBe(false);
    expect(await rec({ wallet: 'wB' + tag, mint, symbol: 'SM', usd: 5, sig: 'sig-tiny' + tag })).toBe(false);
  });
  it('a second distinct wallet makes a signal and notifies opted-in users once', async () => {
    expect(await rec({ wallet: 'wB' + tag, label: 'B', mint, symbol: 'SM', usd: 80, sig: 'sig2' + tag })).toBe(true);
    const mine = await query(`SELECT user_id, payload FROM notifications WHERE kind='smart.buy' AND payload->>'mint'=$1`, [mint]);
    const ids = mine.map((r: any) => r.user_id);
    expect(ids).toContain(users[0]); expect(ids).toContain(users[1]); expect(ids).not.toContain(users[2]);
    expect(mine[0].payload.wallets).toBe(2);
    // a third wallet right after must not alert the same users again (cooldown)
    await rec({ wallet: 'wC' + tag, mint, symbol: 'SM', usd: 90, sig: 'sig3' + tag });
    const again = await query(`SELECT count(*)::int AS n FROM notifications WHERE kind='smart.buy' AND payload->>'mint'=$1 AND user_id=$2`, [mint, users[0]]);
    expect(again[0].n).toBe(1);
  });
  it('lists the active signal', async () => {
    const s = (await active(6, 50)).find((r: any) => r.mint === mint);
    expect(s?.wallets).toBe(3);
  });
  it('admin and history queries that read swaps and withdrawals run without SQL errors', async () => {
    await query(`INSERT INTO swaps (user_id, from_chain, to_chain, from_symbol, to_symbol, from_amount, to_amount_min, to_amount_est, usd_value, fee_usd, tx_hash, status, engine, plan)
                 VALUES ($1,'bitcoin','ethereum','BTC','USDC',1000,0,0,50,0.25,NULL,'pending','thorchain','{}')`, [users[0]]);
    const hist = await query(`SELECT 1 FROM swaps s WHERE s.user_id=$1`, [users[0]]);
    expect(hist.length).toBe(1);
    const stats = (await query(`SELECT count(*) FILTER (WHERE status='submitted') AS inflight, count(*) FILTER (WHERE status='failed' AND created_at > now() - interval '24 hours') AS failed24h,
                count(*) FILTER (WHERE status='submitted' AND created_at < now() - interval '2 hours') AS stuck FROM swaps`))[0];
    expect(Number(stats.inflight)).toBeGreaterThanOrEqual(0);
    const earn = await query(`SELECT s.engine, count(*)::int AS swaps FROM swaps s WHERE s.status IN ('submitted','confirmed') AND s.created_at > now() - make_interval(days => $1) GROUP BY 1`, [30]);
    expect(Array.isArray(earn)).toBe(true);
  });
});
