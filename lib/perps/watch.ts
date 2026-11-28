import { query } from '@/lib/db';
import { notify } from '@/lib/notify';
import * as hl from './hl';

const LEVELS = [10, 5] as const;   // warn at 10% and again at 5% away from liquidation

/**
 * Worker job: warn people whose positions are getting close to liquidation. One message per position per level;
 * it resets once the position closes or the price moves back to a safe distance (15%+).
 */
export async function checkPerpRisk() {
  const accts = await query<{ user_id: string; address: string }>('SELECT user_id, address FROM perp_accounts WHERE agent_approved');
  if (!accts.length) return;
  const mids = await hl.mids();
  let i = 0;
  const work = async () => {
    for (let a = accts[i++]; a; a = accts[i++]) {
      try {
        const ch = await hl.clearinghouse(a.address);
        const live = new Set<string>();
        for (const { position: p } of ch.assetPositions) {
          const szi = Number(p.szi); const liq = p.liquidationPx == null ? 0 : Number(p.liquidationPx); const mark = Number(mids[p.coin]);
          if (!szi || !liq || !mark) continue;
          live.add(p.coin);
          const long = szi > 0, dist = long ? (mark - liq) / mark : (liq - mark) / mark;
          if (dist > 0.15) { await query('DELETE FROM perp_risk_alerts WHERE user_id=$1 AND coin=$2', [a.user_id, p.coin]); continue; }
          for (const lv of LEVELS) {
            if (dist * 100 > lv) continue;
            const fresh = await query(`INSERT INTO perp_risk_alerts (user_id, coin, level) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING level`, [a.user_id, p.coin, lv]);
            if (fresh.length) await notify(null, a.user_id, 'perp.risk', { coin: p.coin, side: long ? 'long' : 'short', distance: Math.max(0, dist) });
          }
        }
        // positions that no longer exist: forget their warnings
        await query('DELETE FROM perp_risk_alerts WHERE user_id=$1 AND NOT (coin = ANY($2::text[]))', [a.user_id, [...live]]);
      } catch (e: any) { console.error('[perps-watch]', a.user_id, e?.message ?? e); }
    }
  };
  await Promise.all([work(), work(), work(), work()]);
}
