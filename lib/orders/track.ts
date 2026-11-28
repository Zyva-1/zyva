import { notify, notifyFollowersOfTrade } from '@/lib/notify';
import { PublicKey } from '@solana/web3.js';
import { one, query, tx } from '@/lib/db';
import { connection } from '@/lib/solana/connection';
import { getSolUsd } from '@/lib/market-data/dexscreener';
import { applyFill, avgCostMicro, stateFromJson, stateToJson, type PnlFill } from '@/lib/pnl/engine';
import { formatUsdMicro, parseUsdMicro } from '@/lib/fees/engine';
import { QUOTE_ASSETS, type QuoteAsset } from '@/lib/solana/constants';
import { transition } from '@/lib/orders/execute';
import { isTerminal } from '@/lib/orders/state-machine';
import type { OrderStatus } from '@/types';
import { isGoodTrader, recordSmartBuy } from '@/lib/smart/signal';

interface OpenOrder {
  id: string; user_id: string; quote_id: string; side: 'buy' | 'sell'; status: OrderStatus; tx_hash: string;
  last_valid_block_height: string | null; signed_tx: string | null; wallet_address: string;
}

const big = (v: unknown) => BigInt(String(v ?? 0));

/** Token-balance delta (base units) for `owner`'s account of `mint` in a confirmed tx. */
export function tokenDelta(meta: any, owner: string, mint: string): bigint {
  const sum = (list: any[] | null | undefined) =>
    (list ?? []).filter((b) => b.owner === owner && b.mint === mint).reduce<bigint>((a: bigint, b: any) => a + big(b.uiTokenAmount?.amount), 0n);
  return sum(meta.postTokenBalances) - sum(meta.preTokenBalances);
}

/** Native SOL delta (lamports) for the account at `index`. */
export function lamportDelta(meta: any, index: number): bigint {
  return big(meta.postBalances[index]) - big(meta.preBalances[index]);
}

/**
 * Decode a confirmed swap and write: fill, ledger entries, position/PnL, feed item, notification.
 * Idempotent: the order row is locked and only a `submitted` order is processed.
 */
export async function recordFill(orderId: string, parsed: any, finalStatus: 'confirmed' | 'finalized'): Promise<void> {
  const meta = parsed.meta;
  const blockTime = new Date((parsed.blockTime ?? Math.floor(Date.now() / 1000)) * 1000);

  let smart: { userId: string; mint: string; symbol: string; usd: number; sig: string } | null = null;
  await tx(async (c) => {
    const o = (await c.query(
      `SELECT o.*, w.address AS wallet_address FROM orders o JOIN wallets w ON w.id=o.wallet_id WHERE o.id=$1 FOR UPDATE OF o`, [orderId])).rows[0];
    if (!o || o.status !== 'submitted') return;
    const q = (await c.query('SELECT * FROM quotes WHERE id=$1', [o.quote_id])).rows[0];
    const tradedMint = o.side === 'buy' ? q.token_out : q.token_in;
    const token = (await c.query('SELECT * FROM tokens WHERE address=$1', [tradedMint])).rows[0];
    const feeAsset = q.fee_asset as QuoteAsset;
    const qa = QUOTE_ASSETS[feeAsset];
    const feeAmount = big(q.fee_amount);
    const feeUsdMicro = parseUsdMicro(q.fee_usd);
    const qaUsd = Number(q.disclosure.quoteAssetUsd);
    const networkFee = big(meta.fee);

    const keys = parsed.transaction.message.getAccountKeys?.({ accountKeysFromLookups: meta.loadedAddresses })
      ?? { staticAccountKeys: parsed.transaction.message.staticAccountKeys };
    const userIdx = (keys.staticAccountKeys as PublicKey[]).findIndex((k) => k.toBase58() === o.wallet_address);

    let tokenQty: bigint;
    let amountOut: bigint;
    let grossUsdMicro: bigint;
    const dec = BigInt(token.decimals);
    const priceMicro = BigInt(Math.round(qaUsd * 1e6));

    if (o.side === 'buy') {
      tokenQty = tokenDelta(meta, o.wallet_address, tradedMint);
      amountOut = tokenQty;
      grossUsdMicro = parseUsdMicro(q.notional_usd) - feeUsdMicro; // value actually swapped (fee excluded)
    } else {
      tokenQty = big(q.amount_in);
      const delta = feeAsset === 'SOL'
        ? lamportDelta(meta, userIdx) + feeAmount + networkFee
        : tokenDelta(meta, o.wallet_address, qa.mint) + feeAmount;
      grossUsdMicro = (delta * priceMicro) / 10n ** BigInt(qa.decimals); // proceeds BEFORE the zyva fee
      amountOut = delta - feeAmount;
    }
    if (tokenQty <= 0n) {
      await c.query(`UPDATE orders SET status='failed', error_code='DECODE_FAILED', updated_at=now() WHERE id=$1`, [orderId]);
      return;
    }
    const tokenWhole = Number(tokenQty) / 10 ** token.decimals;
    const priceUsd = tokenWhole > 0 ? Number(grossUsdMicro) / 1e6 / tokenWhole : 0;
    const solUsd = await getSolUsd().catch(() => (feeAsset === 'SOL' ? qaUsd : 0));
    const gasUsdMicro = BigInt(Math.round((Number(networkFee) / 1e9) * solUsd * 1e6));

    const fill = (await c.query(
      `INSERT INTO fills (order_id,user_id,token_id,side,amount_in,amount_out,token_qty,price_usd,gross_usd,fee_amount,fee_asset,fee_usd,
                          fee_tier,fee_rate_bps,fee_schedule_version,gas_paid,gas_usd,block_time)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
      [orderId, o.user_id, token.id, o.side, q.amount_in, amountOut.toString(), tokenQty.toString(), priceUsd.toFixed(8),
       formatUsdMicro(grossUsdMicro), feeAmount.toString(), feeAsset, q.fee_usd, q.fee_tier, q.fee_bps, q.fee_schedule_version,
       networkFee.toString(), formatUsdMicro(gasUsdMicro), blockTime],
    )).rows[0];

    // Shadow ledger (append-only)
    const L = (type: string, asset: string, amount: bigint) =>
      c.query('INSERT INTO ledger_entries (user_id,wallet_id,type,asset,amount,tx_hash,ref_id) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [o.user_id, o.wallet_id, type, asset, amount.toString(), o.tx_hash, orderId]);
    if (o.side === 'buy') {
      await L('trade', feeAsset, -(big(q.amount_in) - feeAmount));
      await L('trade', tradedMint, tokenQty);
    } else {
      await L('trade', tradedMint, -tokenQty);
      await L('trade', feeAsset, amountOut + feeAmount);
    }
    await L('fee', feeAsset, -feeAmount);

    // PnL engine (our own recorded fills only)
    const posRow = (await c.query('SELECT * FROM positions WHERE user_id=$1 AND token_id=$2 FOR UPDATE', [o.user_id, token.id])).rows[0];
    let state = stateFromJson(posRow?.state, token.decimals);
    const prevClosed = state.closed.length;
    const prevRealized = state.realizedPnlUsdMicro;
    if (o.side === 'sell' && state.qty < tokenQty) {
      // Tokens acquired outside Zyva: price the shortfall at market and flag as external basis.
      const short = tokenQty - state.qty;
      const usd = BigInt(Math.round((Number(short) / 10 ** token.decimals) * priceUsd * 1e6));
      state = applyFill(state, { side: 'buy', qty: short, usdMicro: usd, feeUsdMicro: 0n, gasUsdMicro: 0n, externalBasis: true });
    }
    const pf: PnlFill = { side: o.side, qty: tokenQty, usdMicro: grossUsdMicro, feeUsdMicro, gasUsdMicro, externalBasis: false };
    const wasFlat = state.qty === 0n;
    state = applyFill(state, pf);
    const closedNow = state.closed.length > prevClosed;
    await c.query(
      `INSERT INTO positions (user_id,token_id,qty,cost_basis_usd,avg_cost_usd,realized_pnl_usd,state,has_external_basis,opened_at,closed_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now(), $9, now())
       ON CONFLICT (user_id, token_id) DO UPDATE SET qty=$3, cost_basis_usd=$4, avg_cost_usd=$5, realized_pnl_usd=$6, state=$7,
         has_external_basis=$8, closed_at=$9, opened_at = CASE WHEN positions.qty = 0 THEN now() ELSE positions.opened_at END, updated_at=now()`,
      [o.user_id, token.id, state.qty.toString(), formatUsdMicro(state.costBasisUsdMicro), formatUsdMicro(avgCostMicro(state)),
       formatUsdMicro(state.realizedPnlUsdMicro), JSON.stringify(stateToJson(state)), state.hasExternalBasis, closedNow ? blockTime : null],
    );

    // Feed + notification
    const kind = o.side === 'buy' ? (wasFlat ? 'new_position' : 'buy') : closedNow ? 'closed_position' : 'sell';
    await c.query('INSERT INTO feed_items (user_id,kind,token_id,usd_value,pnl_usd,fill_id) VALUES ($1,$2,$3,$4,$5,$6)',
      [o.user_id, kind, token.id, formatUsdMicro(grossUsdMicro), o.side === 'sell' ? formatUsdMicro(state.realizedPnlUsdMicro - prevRealized) : null, fill.id]);
    await notify(c, o.user_id, 'trade.confirmed', { orderId, side: o.side, symbol: token.symbol, txHash: o.tx_hash, usd: formatUsdMicro(grossUsdMicro), pnlUsd: o.side === 'sell' ? formatUsdMicro(state.realizedPnlUsdMicro - prevRealized) : null });
    // Followers hear about entries AND exits (partial sells and full closes), so they can follow a trader out as well as in.
    if (Number(formatUsdMicro(grossUsdMicro)) >= Number(process.env.FEED_MIN_USD ?? 20)) {
      const h = (await c.query('SELECT handle FROM users WHERE id=$1', [o.user_id])).rows[0]?.handle;
      await notifyFollowersOfTrade(c, o.user_id, {
        handle: h, kind, symbol: token.symbol, mint: token.address, usd: formatUsdMicro(grossUsdMicro),
        pnlUsd: o.side === 'sell' ? formatUsdMicro(state.realizedPnlUsdMicro - prevRealized) : null,
      });
    }
    if (o.side === 'buy') smart = { userId: o.user_id, mint: token.address, symbol: token.symbol, usd: Number(formatUsdMicro(grossUsdMicro)), sig: o.tx_hash };
    await c.query(`UPDATE orders SET status=$2, updated_at=now() WHERE id=$1`, [orderId, finalStatus]);
    await c.query('INSERT INTO order_transitions (order_id,from_status,to_status,note) VALUES ($1,$2,$3,$4)', [orderId, 'submitted', finalStatus, 'filled']);
  });
  // After the fill is safely saved: if a proven Zyva trader just bought, that counts toward a smart-money signal. Never allowed to break fill recording.
  if (smart) {
    const s = smart as { userId: string; mint: string; symbol: string; usd: number; sig: string };
    try { const g = await isGoodTrader(s.userId); if (g) await recordSmartBuy({ wallet: `zyva:${g.handle}`, label: `@${g.handle}`, mint: s.mint, symbol: s.symbol, usd: s.usd, sig: s.sig }); } catch (e: any) { console.error('[smart]', e?.message ?? e); }
  }
}

/** One tracking pass for an order. Returns the resulting status. */
export async function trackOrder(orderId: string): Promise<OrderStatus> {
  const o = await one<OpenOrder>(
    `SELECT o.id,o.user_id,o.quote_id,o.side,o.status,o.tx_hash,o.last_valid_block_height,o.signed_tx,w.address AS wallet_address
       FROM orders o JOIN wallets w ON w.id=o.wallet_id WHERE o.id=$1`, [orderId]);
  if (!o) throw new Error('order not found');
  if (isTerminal(o.status) || o.status === 'quoted' || !o.tx_hash) return o.status;
  const conn = connection();

  const st = (await conn.getSignatureStatuses([o.tx_hash], { searchTransactionHistory: true })).value[0];
  if (st?.err) {
    await transition(o.id, o.status, 'failed', JSON.stringify(st.err), { error_code: 'ONCHAIN_REVERT', error_detail: JSON.stringify(st.err).slice(0, 500) }).catch(() => {});
    return 'failed';
  }
  if (st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) {
    if (o.status === 'submitted') {
      const parsed = await conn.getTransaction(o.tx_hash, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
      if (!parsed?.meta) return o.status; // not indexed yet, try again next pass
      await recordFill(o.id, parsed, st.confirmationStatus === 'finalized' ? 'finalized' : 'confirmed').catch((e) => {
        console.error('[track] recordFill failed', o.id, e);
      });
    } else if (st.confirmationStatus === 'finalized') {
      await transition(o.id, 'confirmed', 'finalized', 'finalized').catch(() => {});
    }
    return (await one<{ status: OrderStatus }>('SELECT status FROM orders WHERE id=$1', [o.id]))!.status;
  }

  if (o.status === 'submitted') {
    // Not landed. Rebroadcast the SAME signed tx (never re-sign: two different swaps landing = double trade).
    const valid = o.last_valid_block_height ? await conn.getBlockHeight('confirmed') <= BigInt(o.last_valid_block_height) : false;
    if (valid && o.signed_tx) {
      await conn.sendRawTransaction(Buffer.from(o.signed_tx, 'base64'), { skipPreflight: true, maxRetries: 0 }).catch(() => {});
      return 'submitted';
    }
    // Blockhash expired and no status: the tx can no longer land.
    const again = (await conn.getSignatureStatuses([o.tx_hash], { searchTransactionHistory: true })).value[0];
    if (!again) {
      await transition(o.id, 'submitted', 'expired', 'blockhash expired', { error_code: 'EXPIRED' }).catch(() => {});
      return 'expired';
    }
  }
  return o.status;
}

/** Poll one order until terminal / confirmed, up to maxMs. Used right after submit and by the worker. */
export async function pollOrder(orderId: string, maxMs = 45_000, everyMs = 500): Promise<OrderStatus> {
  const end = Date.now() + maxMs;
  let s: OrderStatus = 'submitted';
  while (Date.now() < end) {
    s = await trackOrder(orderId).catch(() => s);
    if (s !== 'submitted') break;
    await new Promise((r) => setTimeout(r, everyMs));
  }
  return s;
}

export async function sweepOpenOrders(): Promise<number> {
  const rows = await query<{ id: string }>(`SELECT id FROM orders WHERE status IN ('submitted','confirmed') ORDER BY created_at LIMIT 200`);
  for (const r of rows) await trackOrder(r.id).catch((e) => console.error('[sweep]', r.id, e?.message));
  return rows.length;
}

