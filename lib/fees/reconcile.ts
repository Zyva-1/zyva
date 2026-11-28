import { query } from '@/lib/db';

export interface FeeMismatch { fillId: string; orderId: string; handle: string; problem: string; quoted: string; charged: string }

/**
 * Fee reconciliation: for every fill in the window, the fee we recorded must equal the fee we quoted
 * (same amount, asset, rate, tier, schedule version) and must equal rate x notional within rounding.
 * Anything else is a mismatch that an admin has to look at. (The on-chain fee-wallet balance check needs RPC
 * access and is done separately once Helius is connected.)
 */
export async function reconcileFees(days = 7): Promise<{ checked: number; mismatches: FeeMismatch[] }> {
  const rows = await query<any>(
    `SELECT f.id AS fill_id, f.order_id, u.handle,
            f.fee_amount AS f_amt, q.fee_amount AS q_amt, f.fee_asset AS f_asset, q.fee_asset AS q_asset,
            f.fee_rate_bps AS f_bps, q.fee_bps AS q_bps, f.fee_tier AS f_tier, q.fee_tier AS q_tier,
            f.fee_schedule_version AS f_ver, q.fee_schedule_version AS q_ver,
            f.fee_usd AS f_usd, q.fee_usd AS q_usd, q.notional_usd
       FROM fills f JOIN orders o ON o.id = f.order_id JOIN quotes q ON q.id = o.quote_id JOIN users u ON u.id = f.user_id
      WHERE f.block_time > now() - make_interval(days => $1)
      ORDER BY f.block_time DESC`, [days]);
  const out: FeeMismatch[] = [];
  for (const r of rows) {
    const base = { fillId: r.fill_id, orderId: r.order_id, handle: r.handle };
    if (r.f_amt !== r.q_amt || r.f_asset !== r.q_asset) out.push({ ...base, problem: 'Charged fee differs from quoted fee', quoted: `${r.q_amt} ${r.q_asset}`, charged: `${r.f_amt} ${r.f_asset}` });
    else if (r.f_bps !== r.q_bps || r.f_tier !== r.q_tier || r.f_ver !== r.q_ver) out.push({ ...base, problem: 'Rate, tier or schedule version differs from quote', quoted: `${r.q_tier} ${r.q_bps}bps v${r.q_ver}`, charged: `${r.f_tier} ${r.f_bps}bps v${r.f_ver}` });
    else {
      const expected = (Number(r.notional_usd) * Number(r.q_bps)) / 10_000;
      if (Math.abs(expected - Number(r.f_usd)) > 0.00001 + expected * 1e-6)
        out.push({ ...base, problem: 'Fee is not rate x notional', quoted: expected.toFixed(6), charged: String(r.f_usd) });
    }
  }
  return { checked: rows.length, mismatches: out };
}
