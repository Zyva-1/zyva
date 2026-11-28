import { describe, it, expect, beforeAll, afterAll } from 'vitest';

// Integration test: needs a migrated Postgres. Skipped unless DATABASE_URL is set.
const run = process.env.DATABASE_URL ? describe : describe.skip;

run('fee reconciliation + earnings numbers', () => {
  let query: any, pool: any, reconcileFees: any;
  let uid: string, tok: string;
  const tag = Date.now().toString(36); // fills are append-only by design, so each run uses its own throwaway user/token in the TEST database
  const mkFill = async (n: number, o: { fee: string; feeUsd?: string; bps?: number; quoteFee?: string }) => {
    const wallet = (await query(`INSERT INTO wallets (user_id,address) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`, [uid, 'W' + tag + n]))[0]?.id
      ?? (await query('SELECT id FROM wallets WHERE user_id=$1', [uid]))[0].id;
    const q = (await query(
      `INSERT INTO quotes (user_id,side,token_in,token_out,amount_in,est_out,slippage_bps,route,disclosure,fee_bps,fee_tier,fee_schedule_version,fee_amount,fee_asset,fee_usd,notional_usd,expires_at)
       VALUES ($1,'buy','SOL','MINT',1000,900,100,'{}','{}',50,'T1',1,$2,'SOL','0.25','50',now()+interval '1 min') RETURNING id`, [uid, o.quoteFee ?? o.fee]))[0].id;
    const ord = (await query(`INSERT INTO orders (user_id,wallet_id,quote_id,side,status,slippage_bps) VALUES ($1,$2,$3,'buy','finalized',100) RETURNING id`, [uid, wallet, q]))[0].id;
    await query(
      `INSERT INTO fills (order_id,user_id,token_id,side,amount_in,amount_out,token_qty,price_usd,gross_usd,fee_amount,fee_asset,fee_usd,fee_tier,fee_rate_bps,fee_schedule_version,block_time)
       VALUES ($1,$2,$3,'buy',1000,900,900,1,'50',$4,'SOL',$5,'T1',$6,1,now())`, [ord, uid, tok, o.fee, o.feeUsd ?? '0.25', o.bps ?? 50]);
  };
  beforeAll(async () => {
    ({ query, pool } = await import('@/lib/db'));
    ({ reconcileFees } = await import('@/lib/fees/reconcile'));
    uid = (await query(`INSERT INTO users (handle,email,privy_did) VALUES ('recon_user'||$1,'r@x.io','did:recon'||$1) RETURNING id`, [tag]))[0].id;
    tok = (await query(`INSERT INTO tokens (address,symbol,name,decimals) VALUES ('MINT_RECON'||$1,'RC','Recon',6) RETURNING id`, [tag]))[0].id;
  });
  afterAll(async () => { await pool().end(); });

  it('passes when charged = quoted = rate x notional', async () => {
    await mkFill(1, { fee: '500' });
    const r = await reconcileFees(1);
    expect(r.checked).toBeGreaterThanOrEqual(1);
    expect(r.mismatches.filter((m: any) => m.handle === 'recon_user' + tag)).toHaveLength(0);
  });
  it('flags a charged fee that differs from the quote', async () => {
    await mkFill(2, { fee: '999', quoteFee: '500' });
    const m = (await reconcileFees(1)).mismatches.filter((x: any) => x.handle === 'recon_user' + tag);
    expect(m.some((x: any) => /differs from quoted/.test(x.problem))).toBe(true);
  });
  it('flags a fee that is not rate x notional', async () => {
    await mkFill(3, { fee: '500', feeUsd: '0.40' });
    const m = (await reconcileFees(1)).mismatches.filter((x: any) => x.handle === 'recon_user' + tag);
    expect(m.some((x: any) => /not rate x notional/.test(x.problem))).toBe(true);
  });
});
