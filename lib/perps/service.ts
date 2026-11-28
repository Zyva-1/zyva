import crypto from 'node:crypto';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import type { Hex } from 'viem';
import { env } from '@/lib/env';
import { one, query } from '@/lib/db';
import { kv } from '@/lib/redis';
import { notify } from '@/lib/notify';
import { ZyvaError } from '@/types';
import * as hl from './hl';
import { cancelAction, leverageAction, orderAction, roundPx, roundSz, signL1, userAction, userTypedData, sigFromHex, type Sig } from './wire';
import { capLeverage, distanceToLiq, estimateFees, liquidationPrice, MIN_ORDER_USD, sizing } from './math';
import { decryptSecret, encryptSecret } from './crypto';

const ARB_RPC = 'https://arbitrum-one-rpc.publicnode.com';
const ARB_USDC = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
export const MIN_DEPOSIT_USD = 5;           // Hyperliquid loses deposits below 5 USDC
export const MIN_WITHDRAW_USD = 2;          // $1 network fee on every withdrawal
const SLIPPAGE = 0.03;                      // market orders are limit orders 3% through the price, so they fill now but never at a crazy price

function need() { if (!env.perpsEnabled) throw new ZyvaError('PERPS_OFF', 'Perps are not switched on yet', 503); }
const num = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };

/** The user's own EVM wallet is their Hyperliquid account. */
export async function perpsAddress(userId: string): Promise<string> {
  const w = await one<{ address: string }>(`SELECT address FROM wallets WHERE user_id=$1 AND chain_id='arbitrum' AND type='embedded'`, [userId]);
  if (!w) throw new ZyvaError('NO_EVM_WALLET', 'Your Ethereum-style wallet is still being created. Try again in a moment.', 409);
  return w.address.toLowerCase();
}

interface Row { user_id: string; address: string; agent_address: string; agent_key_enc: string; agent_approved: boolean; enable_nonce: string | null }
const loadRow = (userId: string) => one<Row>('SELECT * FROM perp_accounts WHERE user_id=$1', [userId]);

async function arbBalances(address: string): Promise<{ usdc: number; eth: number }> {
  const call = (method: string, params: unknown[]) => fetch(ARB_RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(6000) }).then((r) => r.json()).then((j: any) => j.result as string).catch(() => '0x0');
  const data = '0x70a08231' + address.slice(2).toLowerCase().padStart(64, '0');
  const [u, e] = await Promise.all([call('eth_call', [{ to: ARB_USDC, data }, 'latest']), call('eth_getBalance', [address, 'latest'])]);
  return { usdc: Number(BigInt(u || '0x0')) / 1e6, eth: Number(BigInt(e || '0x0')) / 1e18 };
}

export interface Position {
  coin: string; side: 'long' | 'short'; size: number; entryPx: number; markPx: number; notional: number; margin: number; pnl: number; roe: number;
  liquidationPx: number | null; leverage: number; marginMode: 'cross' | 'isolated'; funding: number; distanceToLiq: number | null;
}
export interface OpenOrder { coin: string; oid: number; side: 'buy' | 'sell'; size: number; price: number; at: number }
export interface PerpsAccount {
  enabled: boolean; builderFeeBps: number; maxLeverage: number; address: string | null;
  stage: 'off' | 'deposit' | 'enable' | 'ready';
  accountValue: number; withdrawable: number; marginUsed: number; unrealizedPnl: number;
  walletUsdc: number; walletGasEth: number; minDeposit: number;
  positions: Position[]; orders: OpenOrder[];
  bridge: string;
  /** Setup still missing on the server (names of settings only). Shown outside production so the owner knows what to add. */
  missing?: string[];
}

function mapPositions(ch: hl.Clearinghouse, mids: Record<string, string>): Position[] {
  return ch.assetPositions.map(({ position: p }) => {
    const szi = num(p.szi); if (!szi) return null;
    const mark = num(mids[p.coin]) || num(p.entryPx);
    const liq = p.liquidationPx == null ? null : num(p.liquidationPx) || null;
    const long = szi > 0;
    return {
      coin: p.coin, side: long ? 'long' : 'short', size: Math.abs(szi), entryPx: num(p.entryPx), markPx: mark, notional: num(p.positionValue), margin: num(p.marginUsed),
      pnl: num(p.unrealizedPnl), roe: num(p.returnOnEquity), liquidationPx: liq, leverage: p.leverage?.value ?? 1, marginMode: p.leverage?.type ?? 'cross',
      funding: -num(p.cumFunding?.sinceOpen), distanceToLiq: distanceToLiq(mark, liq, long),
    } as Position;
  }).filter((x): x is Position => Boolean(x));
}

/** Everything the perps screen needs in one go. */
export async function getAccount(userId: string): Promise<PerpsAccount> {
  const base = { enabled: env.perpsEnabled, builderFeeBps: env.perpsBuilderFee / 10, maxLeverage: env.perpsMaxLeverage, minDeposit: MIN_DEPOSIT_USD, bridge: env.hlBridge };
  const empty = { accountValue: 0, withdrawable: 0, marginUsed: 0, unrealizedPnl: 0, walletUsdc: 0, walletGasEth: 0, positions: [], orders: [] };
  if (!env.perpsEnabled) {
    const missing = [env.perpsKeySecret.length < 24 ? 'PERPS_KEY_SECRET' : '', env.perpsBuilderFee === 0 || /^0x[0-9a-fA-F]{40}$/.test(env.perpsBuilder) ? '' : 'ZYVA_PERPS_BUILDER_ADDRESS', process.env.FEATURE_PERPS === 'false' ? 'FEATURE_PERPS (set to true)' : ''].filter(Boolean);
    return { ...base, address: null, stage: 'off', ...empty, missing: process.env.NODE_ENV === 'production' ? undefined : missing };
  }
  const address = await perpsAddress(userId);
  const [ch, orders, mids, wallet, row] = await Promise.all([hl.clearinghouse(address), hl.openOrders(address), hl.mids(), arbBalances(address), loadRow(userId)]);
  const accountValue = num(ch.marginSummary.accountValue);
  const positions = mapPositions(ch, mids);
  const funded = accountValue > 0 || positions.length > 0;
  let builderOk = false;
  if (funded && row?.agent_approved) builderOk = env.perpsBuilderFee === 0 || num(await hl.maxBuilderFee(address, env.perpsBuilder).catch(() => 0)) >= env.perpsBuilderFee;
  const stage = !funded ? 'deposit' : row?.agent_approved && builderOk ? 'ready' : 'enable';
  return {
    ...base, address, stage, accountValue, withdrawable: num(ch.withdrawable), marginUsed: num(ch.marginSummary.totalMarginUsed),
    unrealizedPnl: positions.reduce((s, p) => s + p.pnl, 0), walletUsdc: wallet.usdc, walletGasEth: wallet.eth, positions,
    orders: orders.map((o) => ({ coin: o.coin, oid: o.oid, side: o.side === 'B' ? 'buy' : 'sell', size: num(o.sz), price: num(o.limitPx), at: o.timestamp })),
  };
}

/* ───────── turning trading on: the user signs two messages with their own wallet ───────── */
export async function prepareEnable(userId: string) {
  need();
  const address = await perpsAddress(userId);
  let row = await loadRow(userId);
  if (!row) {
    const pk = generatePrivateKey();
    const a = privateKeyToAccount(pk);
    await query(`INSERT INTO perp_accounts (user_id, address, agent_address, agent_key_enc) VALUES ($1,$2,$3,$4) ON CONFLICT (user_id) DO NOTHING`, [userId, address, a.address.toLowerCase(), encryptSecret(pk)]);
    row = (await loadRow(userId))!;
  }
  const nonce = Date.now();
  await query('UPDATE perp_accounts SET enable_nonce=$2, updated_at=now() WHERE user_id=$1', [userId, nonce]);
  const agent = userAction('approveAgent', env.hlMainnet, { agentAddress: row.agent_address, agentName: 'zyva', nonce });
  const builder = userAction('approveBuilderFee', env.hlMainnet, { maxFeeRate: `${env.perpsBuilderFee / 1000}%`, builder: env.perpsBuilder.toLowerCase(), nonce: nonce + 1 });
  return {
    address,
    steps: [
      { type: 'approveAgent', typedData: userTypedData('approveAgent', agent) },
      ...(env.perpsBuilderFee > 0 ? [{ type: 'approveBuilderFee', typedData: userTypedData('approveBuilderFee', builder) }] : []),
    ],
  };
}
const sigOf = (hex: string): Sig => { if (!/^0x[0-9a-fA-F]{130}$/.test(hex)) throw new ZyvaError('BAD_SIGNATURE', 'That signature is not valid', 422); return sigFromHex(hex as Hex); };

/** The client sends back only the two signatures. We rebuild each action ourselves from what we stored, so a client cannot change what is approved. */
export async function confirmEnable(userId: string, sigs: { approveAgent: string; approveBuilderFee?: string }) {
  need();
  const row = await loadRow(userId);
  if (!row || !row.enable_nonce) throw new ZyvaError('NOT_PREPARED', 'Start again from the beginning', 409);
  const nonce = Number(row.enable_nonce);
  if (Date.now() - nonce > 10 * 60_000) throw new ZyvaError('EXPIRED', 'That took too long. Start again.', 409);
  const agent = userAction('approveAgent', env.hlMainnet, { agentAddress: row.agent_address, agentName: 'zyva', nonce });
  const r1 = await hl.exchange(agent, nonce, sigOf(sigs.approveAgent));
  if (r1.status !== 'ok') throw new ZyvaError('ENABLE_FAILED', `The exchange refused the trading key: ${String(r1.response).slice(0, 160)}. Make sure your account has a deposit first.`, 422);
  if (env.perpsBuilderFee > 0) {
  if (!sigs.approveBuilderFee) throw new ZyvaError('BAD_SIGNATURE', 'Missing fee approval', 422);
  const bAction = userAction('approveBuilderFee', env.hlMainnet, { maxFeeRate: `${env.perpsBuilderFee / 1000}%`, builder: env.perpsBuilder.toLowerCase(), nonce: nonce + 1 });
  const r2 = await hl.exchange(bAction, nonce + 1, sigOf(sigs.approveBuilderFee));
  if (r2.status !== 'ok') throw new ZyvaError('ENABLE_FAILED', `The exchange refused the fee approval: ${String(r2.response).slice(0, 160)}`, 422);
  }
  await query('UPDATE perp_accounts SET agent_approved=TRUE, enable_nonce=NULL, updated_at=now() WHERE user_id=$1', [userId]);
  await query(`INSERT INTO perp_events (user_id, kind, detail) VALUES ($1,'enable',$2)`, [userId, JSON.stringify({ agent: row.agent_address })]);
  return { ok: true };
}

/* ───────── trading with the trading key ───────── */
let lastNonce = 0;
const nextNonce = () => (lastNonce = Math.max(Date.now(), lastNonce + 1));

async function agentKey(userId: string): Promise<{ pk: Hex; address: string }> {
  const row = await loadRow(userId);
  if (!row || !row.agent_approved) throw new ZyvaError('NOT_ENABLED', 'Turn on perps trading first', 409);
  return { pk: decryptSecret(row.agent_key_enc) as Hex, address: row.address };
}
async function send(userId: string, action: unknown) {
  const { pk } = await agentKey(userId);
  const nonce = nextNonce();
  return hl.exchange(action, nonce, await signL1(pk, action, nonce, env.hlMainnet));
}
async function lock(userId: string) {
  if ((await kv().incr(`perp:lock:${userId}`, 4)) > 1) throw new ZyvaError('BUSY', 'Another perps order is still going through. Wait a second.', 409);
}

export interface OrderInput { coin: string; isBuy: boolean; marginUsd: number; leverage: number }
export interface OrderResult { filled: boolean; size: number; avgPx: number | null; oid: number | null; error: string | null }

/** Parse the exchange's per-order status. */
function parseStatus(r: hl.ExchangeResp): OrderResult {
  if (r.status !== 'ok') return { filled: false, size: 0, avgPx: null, oid: null, error: String(r.response).slice(0, 200) };
  const s = r.response?.data?.statuses?.[0];
  if (s?.filled) return { filled: true, size: num(s.filled.totalSz), avgPx: num(s.filled.avgPx), oid: s.filled.oid ?? null, error: null };
  if (s?.resting) return { filled: false, size: 0, avgPx: null, oid: s.resting.oid ?? null, error: 'Not filled: the price moved away. Nothing was bought.' };
  return { filled: false, size: 0, avgPx: null, oid: null, error: friendly(typeof s?.error === 'string' ? s.error : 'The order was rejected') };
}
function friendly(e: string): string {
  if (/minimum value of \$10/i.test(e)) return 'The position must be worth at least $10. Add margin or leverage.';
  if (/insufficient margin/i.test(e)) return 'Not enough balance in your perps account for that margin.';
  if (/reduce only/i.test(e)) return 'There is no position to close.';
  if (/price too far/i.test(e) || /could not immediately match/i.test(e)) return 'The price moved away before the order filled. Try again.';
  return e;
}

/** Quote used by both the preview and the real order, so what the user sees is what we send. */
export async function quoteOrder(input: OrderInput) {
  const m = await hl.market(input.coin);
  const leverage = capLeverage(input.leverage, m.maxLeverage, env.perpsMaxLeverage);
  const mid = m.midPx || m.markPx;
  const s = sizing(input.marginUsd, leverage, mid);
  const size = roundSz(s.size, m.szDecimals);
  const notional = size * mid;
  const px = roundPx(mid * (input.isBuy ? 1 + SLIPPAGE : 1 - SLIPPAGE), m.szDecimals);
  const margin = notional / leverage;
  return {
    market: m, leverage, mid, px, size, notional, margin,
    liquidationPx: liquidationPrice(mid, size, input.isBuy, margin, m.maxLeverage),
    fees: estimateFees(notional, env.perpsBuilderFee),
  };
}

export async function openPosition(userId: string, input: OrderInput): Promise<OrderResult & { leverage: number }> {
  need();
  await lock(userId);
  if (!(input.marginUsd > 0)) throw new ZyvaError('BAD_AMOUNT', 'Enter an amount', 422);
  const acct = await getAccount(userId);
  if (acct.stage !== 'ready') throw new ZyvaError('NOT_READY', acct.stage === 'deposit' ? 'Add funds to your perps account first' : 'Turn on perps trading first', 409);
  const q = await quoteOrder(input);
  if (q.size <= 0 || q.notional < MIN_ORDER_USD) throw new ZyvaError('TOO_SMALL', `The position must be worth at least $${MIN_ORDER_USD}. Add margin or leverage.`, 422);
  if (q.margin + q.fees.total > acct.withdrawable + 1e-6) throw new ZyvaError('INSUFFICIENT', `You have $${acct.withdrawable.toFixed(2)} available in your perps account. Add funds or lower the amount.`, 422);
  const existing = acct.positions.find((p) => p.coin === q.market.coin);
  if (existing && (existing.side === 'long') !== input.isBuy) throw new ZyvaError('OPPOSITE', `You already have a ${existing.side} on ${q.market.coin}. Close it first.`, 409);
  const isCross = existing ? existing.marginMode === 'cross' : false;   // new positions are isolated: the most you can lose is the margin you put in
  if (!existing || existing.leverage !== q.leverage) {
    const lr = await send(userId, leverageAction(q.market.asset, isCross, q.leverage));
    if (lr.status !== 'ok') throw new ZyvaError('LEVERAGE_FAILED', friendly(String(lr.response)), 422);
  }
  const r = parseStatus(await send(userId, orderAction([{ asset: q.market.asset, isBuy: input.isBuy, px: q.px, sz: q.size, reduceOnly: false, type: { limit: { tif: 'Ioc' } } }], (env.perpsBuilderFee > 0 ? { address: env.perpsBuilder, fee: env.perpsBuilderFee } : undefined))));
  await query(`INSERT INTO perp_events (user_id, kind, coin, is_buy, size, px, notional_usd, status, detail) VALUES ($1,'open',$2,$3,$4,$5,$6,$7,$8)`,
    [userId, q.market.coin, input.isBuy, r.size || q.size, r.avgPx ?? q.mid, q.notional.toFixed(8), r.filled ? 'ok' : 'failed', JSON.stringify({ leverage: q.leverage, error: r.error })]);
  if (r.filled) await notify(null, userId, 'perp.filled', { coin: q.market.coin, side: input.isBuy ? 'long' : 'short', action: 'open', usd: (r.size * (r.avgPx ?? q.mid)).toFixed(2), px: r.avgPx }).catch(() => undefined);
  return { ...r, leverage: q.leverage };
}

export async function closePosition(userId: string, coin: string, percent = 100): Promise<OrderResult> {
  need();
  await lock(userId);
  const acct = await getAccount(userId);
  const p = acct.positions.find((x) => x.coin.toUpperCase() === coin.toUpperCase());
  if (!p) throw new ZyvaError('NO_POSITION', 'You have no open position on that market', 404);
  const m = await hl.market(p.coin);
  const pct = Math.max(1, Math.min(100, Math.round(percent)));
  const sz = pct === 100 ? p.size : roundSz(p.size * pct / 100, m.szDecimals);
  if (sz <= 0) throw new ZyvaError('TOO_SMALL', 'That is smaller than the smallest tradable amount', 422);
  const isBuy = p.side === 'short';
  const mid = m.midPx || m.markPx;
  const px = roundPx(mid * (isBuy ? 1 + SLIPPAGE : 1 - SLIPPAGE), m.szDecimals);
  const r = parseStatus(await send(userId, orderAction([{ asset: m.asset, isBuy, px, sz, reduceOnly: true, type: { limit: { tif: 'Ioc' } } }], (env.perpsBuilderFee > 0 ? { address: env.perpsBuilder, fee: env.perpsBuilderFee } : undefined))));
  await query(`INSERT INTO perp_events (user_id, kind, coin, is_buy, size, px, notional_usd, status, detail) VALUES ($1,'close',$2,$3,$4,$5,$6,$7,$8)`,
    [userId, p.coin, isBuy, r.size || sz, r.avgPx ?? mid, (sz * mid).toFixed(8), r.filled ? 'ok' : 'failed', JSON.stringify({ percent: pct, error: r.error })]);
  if (r.filled) await notify(null, userId, 'perp.filled', { coin: p.coin, side: p.side, action: 'close', usd: (r.size * (r.avgPx ?? mid)).toFixed(2), px: r.avgPx, pnl: (p.pnl * (pct / 100)).toFixed(2) }).catch(() => undefined);
  return r;
}

export async function cancelOrder(userId: string, coin: string, oid: number) {
  need();
  const m = await hl.market(coin);
  const r = await send(userId, cancelAction([{ asset: m.asset, oid }]));
  if (r.status !== 'ok') throw new ZyvaError('CANCEL_FAILED', String(r.response).slice(0, 160), 422);
  return { ok: true };
}

/* ───────── money out: always to the user's own wallet, signed by the user ───────── */
export async function prepareWithdraw(userId: string, amountUsd: number) {
  need();
  const acct = await getAccount(userId);
  if (!(amountUsd >= MIN_WITHDRAW_USD)) throw new ZyvaError('TOO_SMALL', `The smallest withdrawal is $${MIN_WITHDRAW_USD} (a $1 network fee applies)`, 422);
  if (amountUsd > acct.withdrawable + 1e-6) throw new ZyvaError('INSUFFICIENT', `Only $${acct.withdrawable.toFixed(2)} is free to withdraw. Close positions to release more.`, 422);
  const time = Date.now();
  const action = userAction('withdraw3', env.hlMainnet, { destination: acct.address!, amount: String(Number(amountUsd.toFixed(2))), time });
  return { time, amount: action.amount, destination: acct.address, typedData: userTypedData('withdraw3', action) };
}
export async function confirmWithdraw(userId: string, p: { amount: string; time: number; signature: string }) {
  need();
  const address = await perpsAddress(userId);
  if (Math.abs(Date.now() - p.time) > 10 * 60_000) throw new ZyvaError('EXPIRED', 'That took too long. Start again.', 409);
  const action = userAction('withdraw3', env.hlMainnet, { destination: address, amount: p.amount, time: p.time });
  const r = await hl.exchange(action, p.time, sigOf(p.signature));
  if (r.status !== 'ok') throw new ZyvaError('WITHDRAW_FAILED', String(r.response).slice(0, 160), 422);
  await query(`INSERT INTO perp_events (user_id, kind, notional_usd, detail) VALUES ($1,'withdraw',$2,$3)`, [userId, p.amount, JSON.stringify({ to: address })]);
  return { ok: true };
}

export async function history(userId: string) {
  const address = await perpsAddress(userId);
  const fills = await hl.userFills(address).catch(() => []);
  return fills.slice(0, 60).map((f) => ({ coin: f.coin, dir: f.dir, side: f.side === 'B' ? 'buy' : 'sell', size: num(f.sz), px: num(f.px), pnl: num(f.closedPnl), fee: num(f.fee) + num(f.builderFee), time: f.time, hash: f.hash }));
}
