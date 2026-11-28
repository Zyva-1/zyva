import { randomUUID } from 'node:crypto';
import { one, query } from '@/lib/db';
import { ensureToken } from '@/lib/tokens';
import { getUsdPrice } from '@/lib/market-data/dexscreener';
import { createQuote } from '@/lib/orders/quote';
import { executeQuote } from '@/lib/orders/execute';
import { chainBalances } from '@/lib/portfolio';
import { notify } from '@/lib/notify';
import { QUOTE_ASSETS, type QuoteAsset } from '@/lib/solana/constants';
import { MIN_TRADE_USD_MICRO } from '@/lib/fees/engine';
import { toBaseUnits } from '@/lib/units';
import { ZyvaError } from '@/types';
import {
  DEFAULT_EXPIRY_DAYS, KINDS, MAX_ACTIVE_PER_USER, MAX_ATTEMPTS, PERMANENT, defaultSlippageBps, quoteWithinLimit, reached, sideOf, validateTarget, type LimitKind,
} from './rules';

export interface LimitInput {
  kind: LimitKind;
  triggerPriceUsd: number;
  /** buys: dollars to spend */
  amountUsd?: number;
  /** sells: share of the position (1-100) */
  percent?: number;
}
const MIN_BUY_USD = Number(MIN_TRADE_USD_MICRO) / 1e6;

/** Place one order, or a take profit + stop loss pair (sells only; when one fires the other is cancelled). */
export async function createLimitOrders(userId: string, mint: string, inputs: LimitInput[], opts: { slippageBps?: number; quoteAsset?: QuoteAsset; expiresInDays?: number } = {}) {
  if (inputs.length < 1 || inputs.length > 2) throw new ZyvaError('VALIDATION_ERROR', 'Place one order, or a take profit with a stop loss', 422);
  if (inputs.length === 2 && !(inputs.every((i) => sideOf(i.kind) === 'sell') && new Set(inputs.map((i) => i.kind)).size === 2)) {
    throw new ZyvaError('VALIDATION_ERROR', 'Only a take profit and a stop loss can be placed together', 422);
  }
  for (const i of inputs) if (!KINDS.includes(i.kind)) throw new ZyvaError('VALIDATION_ERROR', 'Unknown order type', 422);
  const token = await ensureToken(mint);
  if (token.blocked || token.risk_level === 'blocked') throw new ZyvaError('TOKEN_BLOCKED', 'This token is blocked for safety reasons', 403);
  const active = await one<{ n: string }>(`SELECT count(*) AS n FROM limit_orders WHERE user_id=$1 AND status IN ('active','triggered','submitted')`, [userId]);
  if (Number(active?.n ?? 0) + inputs.length > MAX_ACTIVE_PER_USER) throw new ZyvaError('LIMIT_REACHED', `You can have up to ${MAX_ACTIVE_PER_USER} open orders. Cancel one first.`, 409);
  const price = await getUsdPrice(mint);
  const quoteAsset: QuoteAsset = opts.quoteAsset ?? 'SOL';
  const days = Math.min(90, Math.max(1, opts.expiresInDays ?? DEFAULT_EXPIRY_DAYS));
  const group = inputs.length === 2 ? randomUUID() : null;

  const wallet = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [userId]);
  if (!wallet) throw new ZyvaError('WALLET_NOT_READY', 'Wallet not ready', 409);
  if (inputs.some((i) => sideOf(i.kind) === 'sell')) {
    const held = (await chainBalances(wallet.address)).byMint.get(mint) ?? 0n;
    if (held <= 0n) throw new ZyvaError('INSUFFICIENT_BALANCE', 'You do not hold this token yet, so there is nothing to sell', 409);
  }
  const out: { id: string }[] = [];
  for (const i of inputs) {
    validateTarget(i.kind, price, i.triggerPriceUsd);
    const side = sideOf(i.kind);
    if (side === 'buy' && !(Number(i.amountUsd) >= MIN_BUY_USD)) throw new ZyvaError('AMOUNT_TOO_SMALL', `Minimum order is $${MIN_BUY_USD.toFixed(2)}`, 422);
    if (side === 'sell' && !(Number.isInteger(i.percent) && i.percent! >= 1 && i.percent! <= 100)) throw new ZyvaError('VALIDATION_ERROR', 'Choose how much to sell (1-100%)', 422);
    const slip = Math.min(5000, Math.max(10, opts.slippageBps ?? defaultSlippageBps(i.kind)));
    const row = await one<{ id: string }>(
      `INSERT INTO limit_orders (user_id, token_id, kind, trigger_price_usd, amount_usd, percent, quote_asset, slippage_bps, group_id, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() + make_interval(days => $10)) RETURNING id`,
      [userId, token.id, i.kind, String(i.triggerPriceUsd), side === 'buy' ? String(i.amountUsd) : null, side === 'sell' ? i.percent : null, quoteAsset, slip, group, days]);
    out.push(row!);
  }
  return { ids: out.map((r) => r.id), currentPriceUsd: price };
}

export async function listLimitOrders(userId: string, scope: 'open' | 'history', mint?: string) {
  const open = scope === 'open';
  const rows = await query<any>(
    `SELECT l.id, l.kind, l.trigger_price_usd::float8 AS trigger_price_usd, l.amount_usd::float8 AS amount_usd, l.percent, l.quote_asset, l.status, l.expires_at, l.created_at, l.triggered_at,
            l.error, l.order_id, l.group_id, t.address AS mint, t.symbol, t.name, t.logo_url
       FROM limit_orders l JOIN tokens t ON t.id = l.token_id
      WHERE l.user_id=$1 AND ($2::text IS NULL OR t.address=$2)
        AND (CASE WHEN $3 THEN l.status IN ('active','triggered','submitted') ELSE l.status NOT IN ('active','triggered','submitted') END)
      ORDER BY l.created_at DESC LIMIT 100`, [userId, mint ?? null, open]);
  const prices = new Map<string, number>();
  if (open) await Promise.all([...new Set(rows.map((r) => r.mint as string))].slice(0, 20).map(async (m) => { try { prices.set(m, await getUsdPrice(m)); } catch { /* shown without a price */ } }));
  return rows.map((r) => ({ ...r, currentPriceUsd: prices.get(r.mint) ?? null }));
}

export async function cancelLimitOrder(userId: string, id: string) {
  const r = await query(`UPDATE limit_orders SET status='cancelled', updated_at=now() WHERE id=$1 AND user_id=$2 AND status='active' RETURNING id`, [id, userId]);
  if (!r.length) throw new ZyvaError('INVALID_STATE', 'This order can no longer be cancelled (it already triggered, or is finished)', 409);
}

// ---------------------------------------------------------------- worker

/** One pass: expire old orders, look at prices, fire every order whose trigger was reached. */
export async function checkLimitOrders() {
  await query(`UPDATE limit_orders SET status='expired', updated_at=now() WHERE status='active' AND expires_at < now()`);
  const rows = await query<any>(
    `SELECT l.*, t.address AS mint, t.symbol FROM limit_orders l JOIN tokens t ON t.id=l.token_id
      WHERE l.status='active' AND (l.retry_after IS NULL OR l.retry_after < now()) ORDER BY l.created_at LIMIT 200`);
  if (!rows.length) return;
  const prices = new Map<string, number>();
  await Promise.all([...new Set(rows.map((r) => r.mint as string))].slice(0, 40).map(async (m) => { try { prices.set(m, await getUsdPrice(m)); } catch { /* no price this round: try again next one */ } }));
  for (const r of rows) {
    const price = prices.get(r.mint);
    if (price == null || !reached(r.kind, price, Number(r.trigger_price_usd))) continue;
    await fire(r).catch((e) => console.error('[limit] fire', r.id, e?.message ?? e));
  }
}

async function release(id: string, reason: string, seconds: number) {
  await query(`UPDATE limit_orders SET status='active', triggered_at=NULL, attempts=attempts+1, retry_after=now() + make_interval(secs => $2), error=$3, updated_at=now() WHERE id=$1 AND status='triggered'`, [id, seconds, reason.slice(0, 300)]);
}
async function failOrder(r: any, reason: string) {
  await query(`UPDATE limit_orders SET status='failed', error=$2, updated_at=now() WHERE id=$1`, [r.id, reason.slice(0, 300)]);
  await notify(null, r.user_id, 'limit.failed', { kind: r.kind, symbol: r.symbol, mint: r.mint, reason }).catch(() => undefined);
}

async function fire(r: any) {
  // claim first: two workers (or two ticks) can never both place the trade
  const claimed = await one<{ id: string }>(`UPDATE limit_orders SET status='triggered', triggered_at=now(), updated_at=now() WHERE id=$1 AND status='active' RETURNING id`, [r.id]);
  if (!claimed) return;
  try {
    const wallet = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [r.user_id]);
    if (!wallet) throw new ZyvaError('WALLET_NOT_READY', 'Wallet not ready', 409);
    const token = await ensureToken(r.mint);
    const side = sideOf(r.kind as LimitKind);
    const qa = QUOTE_ASSETS[r.quote_asset as QuoteAsset];
    let amount: bigint;
    if (side === 'buy') {
      const qaUsd = await getUsdPrice(qa.mint);
      amount = toBaseUnits((Number(r.amount_usd) / qaUsd).toFixed(qa.decimals), qa.decimals);
    } else {
      const held = (await chainBalances(wallet.address)).byMint.get(r.mint) ?? 0n;
      if (held <= 0n) throw new ZyvaError('INSUFFICIENT_BALANCE', 'You no longer hold this token', 409);
      amount = r.percent >= 100 ? held : (held * BigInt(r.percent)) / 100n;
    }
    const q = await createQuote({ userId: r.user_id, walletAddress: wallet.address, mint: r.mint, side, quoteAsset: r.quote_asset, amount, slippageBps: r.slippage_bps });
    // what the quote works out to per token: do not fill a limit order at a clearly worse price than asked
    const usd = Number(q.disclosure.notionalUsd);
    const tokens = side === 'buy' ? Number(q.estOut) / 10 ** token.decimals : Number(q.amountIn) / 10 ** token.decimals;
    const quoted = tokens > 0 ? usd / tokens : 0;
    if (quoted > 0 && !quoteWithinLimit(r.kind, quoted, Number(r.trigger_price_usd), r.slippage_bps)) return release(r.id, 'Price moved away before it could fill', 20);
    const ex = await executeQuote(r.user_id, q.quoteId);
    await query(`UPDATE limit_orders SET status='submitted', order_id=$2, error=NULL, updated_at=now() WHERE id=$1`, [r.id, ex.orderId]);
    if (r.group_id) await query(`UPDATE limit_orders SET status='cancelled', error='The other order in this pair was triggered', updated_at=now() WHERE group_id=$1 AND id<>$2 AND status='active'`, [r.group_id, r.id]);
    await notify(null, r.user_id, 'limit.triggered', { kind: r.kind, symbol: r.symbol, mint: r.mint, price: Number(r.trigger_price_usd) }).catch(() => undefined);
  } catch (e: any) {
    const code = e instanceof ZyvaError ? e.code : 'ERROR';
    const msg = e instanceof ZyvaError ? e.message : 'Something went wrong while placing it';
    if (PERMANENT.has(code) || r.attempts + 1 >= MAX_ATTEMPTS) return failOrder(r, msg);
    return release(r.id, msg, 30);
  }
}

/** Mark orders filled/failed once the trade they placed has settled. */
export async function syncLimitOrders() {
  const rows = await query<any>(
    `SELECT l.id, l.user_id, l.kind, o.status AS ostatus, o.error_detail, t.symbol, t.address AS mint
       FROM limit_orders l JOIN orders o ON o.id=l.order_id JOIN tokens t ON t.id=l.token_id WHERE l.status='submitted' LIMIT 100`);
  for (const r of rows) {
    if (r.ostatus === 'confirmed' || r.ostatus === 'finalized') {
      const u = await query(`UPDATE limit_orders SET status='filled', updated_at=now() WHERE id=$1 AND status='submitted' RETURNING id`, [r.id]);
      if (u.length) await notify(null, r.user_id, 'limit.filled', { kind: r.kind, symbol: r.symbol, mint: r.mint }).catch(() => undefined);
    } else if (['failed', 'rejected', 'expired'].includes(r.ostatus)) {
      await failOrder(r, r.error_detail ?? 'The trade did not go through');
    }
  }
}
