/**
 * Always-on worker (run with `npm run worker`, deploy on Railway/Fly/a VM — NOT on Vercel serverless).
 * Jobs: deposit watcher, order tracking/rebroadcast, withdrawal tracking, nightly PnL recompute.
 */
import './load-env';
import { reconcileFees } from '../lib/fees/reconcile';
import { sweepOpenOrders } from '../lib/orders/track';
import { completeDeposits, scanAllWallets } from '../lib/deposits/watcher';
import { scanOtherChains } from '../lib/deposits/multichain';
import { trackWithdrawals, trackChainWithdrawals, trackSwaps } from './withdrawals';
import { checkLimitOrders, syncLimitOrders } from '../lib/limit/engine';
import { checkAlerts } from '../lib/alerts/engine';
import { checkPerpRisk } from '../lib/perps/watch';
import { accrueCommissions } from '../lib/referrals';
import { recomputePnl } from './recompute';
import { deliverNotifications } from '../lib/notify/deliver';
import { pool } from '../lib/db';
import { initMonitor, captureError } from '../lib/monitor';

initMonitor('worker');
process.on('unhandledRejection', (e) => captureError(e, { where: 'unhandledRejection' }));

const every = (ms: number, name: string, fn: () => Promise<unknown>) => {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    try { await fn(); } catch (e: any) { console.error(`[worker:${name}]`, e?.message ?? e); captureError(e, { job: name }); } finally { running = false; }
  }, ms);
};

every(1_000, 'orders', sweepOpenOrders);
every(10_000, 'deposit-scan', scanAllWallets);
every(10_000, 'deposit-complete', completeDeposits);
every(60_000, 'deposit-scan-other-chains', scanOtherChains); // Bitcoin, EVM, Tron, TON, ... by balance change
every(4_000, 'limit-orders', checkLimitOrders);   // limit buy/sell, take profit, stop loss
every(5_000, 'limit-orders-sync', syncLimitOrders);
every(10_000, 'price-alerts', checkAlerts);       // price above/below, % move, market cap
every(20_000, 'perps-risk', checkPerpRisk);
every(30_000, 'referral-accrual', accrueCommissions);   // credits inviters their share of invited users' trading fees       // liquidation warnings
every(15_000, 'withdrawals', trackWithdrawals);
every(20_000, 'chain-withdrawals', trackChainWithdrawals);
every(30_000, 'swaps', trackSwaps);
every(3_000, 'notifications', deliverNotifications); // fallback sweep
// Instant path: Postgres NOTIFY on insert wakes the deliverer immediately (no waiting for the next sweep).
(async function listenForNotifications() {
  let busy = false, again = false;
  const run = async () => {
    if (busy) { again = true; return; }
    busy = true;
    try { do { again = false; await deliverNotifications(); } while (again); } catch (e: any) { console.error('[worker:notify]', e?.message ?? e); } finally { busy = false; }
  };
  try {
    const c = await pool().connect();
    c.on('notification', run);
    c.on('error', () => setTimeout(listenForNotifications, 2_000));
    await c.query('LISTEN zyva_notif');
  } catch (e: any) { console.error('[worker:listen]', e?.message ?? e); setTimeout(listenForNotifications, 5_000); }
})();
// nightly full PnL recompute at ~02:00 UTC to catch incremental drift
let lastRun = '';
every(60_000, 'recompute', async () => {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  if (now.getUTCHours() === 2 && lastRun !== day) { lastRun = day; await recomputePnl(); }
});
// nightly fee reconciliation at ~03:00 UTC: loud log line if any fee charged differs from the fee quoted
let lastRec = '';
every(60_000, 'fee-reconcile', async () => {
  const now = new Date(); const day = now.toISOString().slice(0, 10);
  if (now.getUTCHours() === 3 && lastRec !== day) {
    lastRec = day;
    const r = await reconcileFees(2);
    if (r.mismatches.length) console.error(`[worker] FEE MISMATCH: ${r.mismatches.length} of ${r.checked} fills`, JSON.stringify(r.mismatches.slice(0, 5)));
    else console.log(`[worker] fee reconciliation OK (${r.checked} fills)`);
  }
});
console.log('[worker] started');
