import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

// Integration test: needs a migrated Postgres. Skipped unless DATABASE_URL is set. Chain and Privy are faked: no money moves.
const run = process.env.DATABASE_URL ? describe : describe.skip;

const sent: string[] = [];
let usdcBalance = 1000;
vi.mock('@/lib/solana/connection', () => ({
  connection: () => ({
    getBalance: async () => 50_000_000,
    getParsedTokenAccountsByOwner: async () => ({ value: [{ account: { data: { parsed: { info: { tokenAmount: { uiAmount: usdcBalance } } } } } }] }),
    sendRawTransaction: async () => { const s = 'SIG' + sent.length; sent.push(s); return s; },
    getLatestBlockhash: async () => ({ blockhash: 'x', lastValidBlockHeight: 1 }),
    confirmTransaction: async () => ({ value: { err: null } }),
  }),
}));
vi.mock('@/lib/privy/server', () => ({ privy: () => ({}), signSolanaTransaction: async () => ({ serialize: () => new Uint8Array([1]) }) }));
vi.mock('@/lib/wallet/withdraw', () => ({ buildWithdrawalTx: async () => ({ tx: {} }) }));

run('referral commissions', () => {
  let query: any, pool: any, one: any, accrue: any, release: any;
  const tag = Date.now().toString(36);
  let referrer: string, friend: string, loner: string, admin: string, tok: string;
  let n = 0;
  const fill = async (userId: string, feeUsd: string, when = 'now()') => {
    const w = (await query(`INSERT INTO wallets (user_id,address) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`, [userId, `W${tag}${userId.slice(0, 6)}`]))[0]?.id
      ?? (await query('SELECT id FROM wallets WHERE user_id=$1 AND chain_id=\'solana\'', [userId]))[0].id;
    const q = (await query(
      `INSERT INTO quotes (user_id,side,token_in,token_out,amount_in,est_out,slippage_bps,route,disclosure,fee_bps,fee_tier,fee_schedule_version,fee_amount,fee_asset,fee_usd,notional_usd,expires_at)
       VALUES ($1,'buy','SOL','MINT',1000,900,100,'{}','{}',50,'T1',1,500,'SOL',$2,'50',now()+interval '1 min') RETURNING id`, [userId, feeUsd]))[0].id;
    const ord = (await query(`INSERT INTO orders (user_id,wallet_id,quote_id,side,status,slippage_bps,tx_hash) VALUES ($1,$2,$3,'buy','finalized',100,$4) RETURNING id`, [userId, w, q, `TX${tag}${n++}`]))[0].id;
    return (await query(
      `INSERT INTO fills (order_id,user_id,token_id,side,amount_in,amount_out,token_qty,price_usd,gross_usd,fee_amount,fee_asset,fee_usd,fee_tier,fee_rate_bps,fee_schedule_version,block_time)
       VALUES ($1,$2,$3,'buy',1000,900,900,1,'50',500,'SOL',$4,'T1',50,1,${when}) RETURNING id`, [ord, userId, tok, feeUsd]))[0].id;
  };
  beforeAll(async () => {
    ({ query, pool, one } = await import('@/lib/db'));
    ({ accrueCommissions: accrue, releaseToReferrer: release } = await import('@/lib/referrals'));
    const mk = async (h: string, by: string | null = null) => (await query(`INSERT INTO users (handle,email,privy_did,referred_by) VALUES ($1,$2,$3,$4) RETURNING id`, [h + tag, h + tag + '@x.io', 'did:' + h + tag, by]))[0].id;
    referrer = await mk('ref'); admin = await mk('adm'); friend = await mk('friend', referrer); loner = await mk('loner');
    const { Keypair } = await import('@solana/web3.js');
    await query(`INSERT INTO payout_wallet (privy_wallet_id, address) VALUES ('pw',$1) ON CONFLICT (id) DO UPDATE SET address=$1`, [Keypair.generate().publicKey.toBase58()]);
    await query(`INSERT INTO wallets (user_id,address) VALUES ($1,$2)`, [referrer, (await import('@solana/web3.js')).Keypair.generate().publicKey.toBase58()]);
    tok = (await query(`INSERT INTO tokens (address,symbol,name,decimals) VALUES ('MINT_REF'||$1,'RF','Ref',6) RETURNING id`, [tag]))[0].id;
  });
  afterAll(async () => { await pool().end(); });

  it('gives the inviter 20% of the fee on an invited user\'s trade, and nothing for others', async () => {
    await fill(friend, '1.00'); await fill(loner, '1.00');
    await accrue();
    const rows = await query(`SELECT * FROM referral_commissions WHERE referrer_id=$1`, [referrer]);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount_usd)).toBeCloseTo(0.2, 8);
    expect(rows[0].status).toBe('accrued');
  });
  it('never counts the same trade twice', async () => {
    await accrue(); await accrue();
    expect(await query(`SELECT 1 FROM referral_commissions WHERE referrer_id=$1`, [referrer])).toHaveLength(1);
  });
  it('stops earning after the time limit', async () => {
    const old = (await query(`INSERT INTO users (handle,email,privy_did,referred_by,created_at) VALUES ($1,$2,$3,$4, now() - interval '13 months') RETURNING id`,
      ['old' + tag, 'old' + tag + '@x.io', 'did:old' + tag, referrer]))[0].id;
    await fill(old, '5.00');
    await accrue();
    expect(await query(`SELECT 1 FROM referral_commissions WHERE referrer_id=$1`, [referrer])).toHaveLength(1);
  });
  it('refuses to pay below the minimum', async () => {
    await expect(release(referrer, admin)).rejects.toThrow(/at least/);
    expect((await query(`SELECT status FROM referral_commissions WHERE referrer_id=$1`, [referrer]))[0].status).toBe('accrued');
  });
  it('pays everything owed once, marks it paid, and a second click pays nothing', async () => {
    for (let i = 0; i < 5; i++) await fill(friend, '1.00');          // 5 x 0.20 + the first 0.20 = 1.20 owed
    await accrue();
    const r = await release(referrer, admin);
    expect(r.amountUsd).toBeCloseTo(1.2, 6);
    expect(sent).toHaveLength(1);
    const rows = await query(`SELECT status FROM referral_commissions WHERE referrer_id=$1`, [referrer]);
    expect(rows.every((x: any) => x.status === 'paid')).toBe(true);
    expect((await one(`SELECT status, tx_hash FROM referral_payouts WHERE id=$1`, [r.payoutId])).status).toBe('sent');
    await expect(release(referrer, admin)).rejects.toThrow(/at least/);
    expect(sent).toHaveLength(1);
  });
  it('puts earnings back to "owed" if the payout wallet cannot cover it, and sends nothing', async () => {
    for (let i = 0; i < 6; i++) await fill(friend, '1.00');
    await accrue();
    usdcBalance = 0.5;
    await expect(release(referrer, admin)).rejects.toThrow(/not enough/);
    expect(sent).toHaveLength(1);
    const owed = await query(`SELECT status FROM referral_commissions WHERE referrer_id=$1 AND status='accrued'`, [referrer]);
    expect(owed.length).toBe(6);
  });
});
