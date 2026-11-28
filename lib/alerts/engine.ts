import { one, query } from '@/lib/db';
import { ensureToken } from '@/lib/tokens';
import { getTokenPair, getTokenPairs } from '@/lib/market-data/dexscreener';
import { notify } from '@/lib/notify';
import { ZyvaError } from '@/types';
import { ALERT_EXPIRY_DAYS, MAX_ACTIVE_ALERTS, alertReached, validateAlert, type AlertKind } from './rules';

export interface AlertInput { mint: string; kind: AlertKind; target: number; windowMin?: number }

export async function createAlert(userId: string, i: AlertInput) {
  const token = await ensureToken(i.mint);
  const n = await one<{ n: string }>(`SELECT count(*) AS n FROM price_alerts WHERE user_id=$1 AND status='active'`, [userId]);
  if (Number(n?.n ?? 0) >= MAX_ACTIVE_ALERTS) throw new ZyvaError('LIMIT_REACHED', `You can have up to ${MAX_ACTIVE_ALERTS} active alerts. Delete one first.`, 409);
  const pair = await getTokenPair(i.mint);
  if (!pair) throw new ZyvaError('PRICE_UNAVAILABLE', 'Price unavailable for this token', 503);
  validateAlert(i.kind, i.target, i.windowMin, { price: pair.priceUsd, marketCap: pair.marketCap });
  const row = await one<{ id: string }>(
    `INSERT INTO price_alerts (user_id, token_id, kind, target, window_min, base_price, base_at, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6, now(), now() + make_interval(days => $7)) RETURNING id`,
    [userId, token.id, i.kind, i.target, i.kind === 'pct_move' ? i.windowMin : null, i.kind === 'pct_move' ? pair.priceUsd : null, ALERT_EXPIRY_DAYS]);
  return { id: row!.id };
}

export async function listAlerts(userId: string, scope: 'open' | 'history', mint?: string) {
  const rows = await query<any>(
    `SELECT a.id, a.kind, a.target::float8 AS target, a.window_min, a.status, a.expires_at, a.triggered_at, t.address AS mint, t.symbol, t.logo_url
       FROM price_alerts a JOIN tokens t ON t.id=a.token_id
      WHERE a.user_id=$1 AND ${scope === 'open' ? `a.status='active'` : `a.status<>'active'`} ${mint ? 'AND t.address=$2' : ''}
      ORDER BY a.created_at DESC LIMIT 100`, mint ? [userId, mint] : [userId]);
  const prices = await getTokenPairs([...new Set(rows.map((r) => r.mint))]).catch(() => new Map());
  return rows.map((r) => ({ ...r, currentPriceUsd: prices.get(r.mint)?.priceUsd ?? null, currentMarketCap: prices.get(r.mint)?.marketCap ?? null }));
}

export async function deleteAlert(userId: string, id: string) {
  const r = await query(`UPDATE price_alerts SET status='cancelled' WHERE id=$1 AND user_id=$2 AND status='active' RETURNING id`, [id, userId]);
  if (!r.length) throw new ZyvaError('NOT_FOUND', 'Alert not found', 404);
}

/** Worker job: check every active alert against the latest price / market cap (one batched lookup per token). */
export async function checkAlerts() {
  await query(`UPDATE price_alerts SET status='expired' WHERE status='active' AND expires_at < now()`);
  const rows = await query<any>(
    `SELECT a.id, a.user_id, a.kind, a.target::float8 AS target, a.window_min, a.base_price::float8 AS base_price, a.base_at, t.address AS mint, t.symbol
       FROM price_alerts a JOIN tokens t ON t.id=a.token_id WHERE a.status='active' LIMIT 2000`);
  if (!rows.length) return;
  const pairs = await getTokenPairs([...new Set(rows.map((r) => r.mint))]);
  for (const r of rows) {
    const p = pairs.get(r.mint);
    if (!p || !(p.priceUsd > 0)) continue;
    const snap = { price: p.priceUsd, marketCap: p.marketCap };
    if (alertReached({ kind: r.kind, target: r.target, basePrice: r.base_price }, snap)) {
      // claim atomically so two workers never both notify
      const won = await query(`UPDATE price_alerts SET status='triggered', triggered_at=now() WHERE id=$1 AND status='active' RETURNING id`, [r.id]);
      if (won.length) await notify(null, r.user_id, 'alert.price', { kind: r.kind, target: r.target, windowMin: r.window_min, symbol: r.symbol, mint: r.mint, price: p.priceUsd, marketCap: p.marketCap }).catch(() => undefined);
    } else if (r.kind === 'pct_move' && r.base_at && Date.now() - new Date(r.base_at).getTime() > r.window_min * 60_000) {
      await query(`UPDATE price_alerts SET base_price=$2, base_at=now() WHERE id=$1 AND status='active'`, [r.id, p.priceUsd]); // window rolled over
    }
  }
}
