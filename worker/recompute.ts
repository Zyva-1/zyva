import { query, tx } from '../lib/db';
import { applyFill, avgCostMicro, emptyPosition, stateToJson, type PnlFill } from '../lib/pnl/engine';
import { formatUsdMicro, parseUsdMicro } from '../lib/fees/engine';

/**
 * Nightly full recompute of every position from the immutable `fills` table. Detects drift between the
 * incremental engine and a clean replay; logs mismatches (and repairs them, since fills are the source of truth).
 */
export async function recomputePnl() {
  const pairs = await query<{ user_id: string; token_id: string; decimals: number }>(
    `SELECT DISTINCT f.user_id, f.token_id, t.decimals FROM fills f JOIN tokens t ON t.id=f.token_id`);
  let drift = 0;
  for (const p of pairs) {
    const fills = await query<any>(`SELECT * FROM fills WHERE user_id=$1 AND token_id=$2 ORDER BY block_time, created_at`, [p.user_id, p.token_id]);
    let s = emptyPosition(p.decimals);
    for (const f of fills) {
      const qty = BigInt(f.token_qty);
      if (f.side === 'sell' && s.qty < qty) {
        const short = qty - s.qty;
        const usd = BigInt(Math.round((Number(short) / 10 ** p.decimals) * Number(f.price_usd) * 1e6));
        s = applyFill(s, { side: 'buy', qty: short, usdMicro: usd, feeUsdMicro: 0n, gasUsdMicro: 0n, externalBasis: true });
      }
      const fill: PnlFill = { side: f.side, qty, usdMicro: parseUsdMicro(f.gross_usd), feeUsdMicro: parseUsdMicro(f.fee_usd), gasUsdMicro: parseUsdMicro(f.gas_usd) };
      s = applyFill(s, fill);
    }
    const cur = await query<any>('SELECT realized_pnl_usd, qty FROM positions WHERE user_id=$1 AND token_id=$2', [p.user_id, p.token_id]);
    const expected = Number(formatUsdMicro(s.realizedPnlUsdMicro));
    if (!cur[0] || Math.abs(Number(cur[0].realized_pnl_usd) - expected) > 0.000001 || cur[0].qty !== s.qty.toString()) {
      drift++;
      console.warn('[recompute] drift', p.user_id, p.token_id);
      await tx(async (c) => {
        await c.query(
          `UPDATE positions SET qty=$3, cost_basis_usd=$4, avg_cost_usd=$5, realized_pnl_usd=$6, state=$7, updated_at=now() WHERE user_id=$1 AND token_id=$2`,
          [p.user_id, p.token_id, s.qty.toString(), formatUsdMicro(s.costBasisUsdMicro), formatUsdMicro(avgCostMicro(s)), formatUsdMicro(s.realizedPnlUsdMicro), JSON.stringify(stateToJson(s))]);
      });
    }
  }
  console.log(`[recompute] ${pairs.length} positions checked, ${drift} repaired`);
}
