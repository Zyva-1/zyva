import { memo } from '@/lib/mcache';
import { friendlyMessage } from '@/lib/friendly-error';
import { notify } from '@/lib/notify';
import bs58 from 'bs58';
import {
  AddressLookupTableAccount, PublicKey, SystemProgram, TransactionInstruction,
  TransactionMessage, VersionedTransaction,
} from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { one, query } from '@/lib/db';
import { env } from '@/lib/env';
import { connection } from '@/lib/solana/connection';
import { currentPriority } from '@/lib/solana/priority';
import { getQuote, getSwapInstructions, type JupiterQuote } from '@/lib/jupiter/client';
import { signSolanaTransaction } from '@/lib/privy/server';
import { guardInstructions } from '@/lib/solana/guard';
import { PUMP_PROGRAM, QUOTE_ASSETS, WSOL_MINT, type QuoteAsset } from '@/lib/solana/constants';
import { pumpQuote, pumpTradeInstructions } from '@/lib/venues/pumpfun';
import { assertFeatureOn } from '@/lib/killswitch';
import { assertTransition } from '@/lib/orders/state-machine';
import { PRIORITY_FEE_CAP_LAMPORTS } from '@/lib/orders/quote';
import { type OrderStatus, ZyvaError } from '@/types';

export async function transition(orderId: string, from: OrderStatus, to: OrderStatus, note?: string, extra: Record<string, unknown> = {}) {
  assertTransition(from, to);
  const sets = ['status=$3', 'updated_at=now()'];
  const vals: unknown[] = [orderId, from, to];
  for (const [k, v] of Object.entries(extra)) { vals.push(v); sets.push(`${k}=$${vals.length}`); }
  const rows = await query(`UPDATE orders SET ${sets.join(', ')} WHERE id=$1 AND status=$2 RETURNING id`, vals);
  if (rows.length === 0) throw new ZyvaError('INVALID_TRANSITION', `Order is no longer ${from}`, 409);
  await query('INSERT INTO order_transitions (order_id, from_status, to_status, note) VALUES ($1,$2,$3,$4)', [orderId, from, to, note ?? null]);
  if (to === 'failed' || to === 'expired') {
    const o = await query<{ user_id: string; side: string }>('SELECT user_id, side FROM orders WHERE id=$1', [orderId]);
    if (o[0]) await notify(null, o[0].user_id, 'trade.failed', { orderId, side: o[0].side, symbol: 'token', reason: note ?? to }).catch(() => {});
  }
}

async function reject(orderId: string, code: string, detail: string, status = 422): Promise<never> {
  await transition(orderId, 'quoted', 'rejected', code, { error_code: code, error_detail: detail.slice(0, 500) }).catch(() => {});
  throw new ZyvaError(code, detail, status);
}

interface QuoteRow {
  id: string; user_id: string; side: 'buy' | 'sell'; token_in: string; token_out: string; amount_in: string; est_out: string;
  slippage_bps: number; route: JupiterQuote; disclosure: any; fee_amount: string; fee_asset: QuoteAsset; expires_at: string;
}

/**
 * Trade lifecycle steps 2-6: validate quote, risk checks, build (swap + fee leg, ONE atomic tx),
 * simulate (mandatory), guard, sign via Privy session policy, submit.
 * Tracking (step 7) happens in lib/orders/track.ts.
 */
export async function executeQuote(userId: string, quoteId: string): Promise<{ orderId: string; status: OrderStatus; txHash: string }> {
  // Independent lookups run together: every database round trip costs real time on a distant server.
  const [q, wallet] = await Promise.all([
    one<QuoteRow>('SELECT * FROM quotes WHERE id=$1 AND user_id=$2', [quoteId, userId]),
    one<{ id: string; address: string; privy_wallet_id: string | null }>(
      `SELECT id, address, privy_wallet_id FROM wallets WHERE user_id=$1 AND chain_id='solana' AND type='embedded'`, [userId]),
  ]);
  if (!q) throw new ZyvaError('QUOTE_NOT_FOUND', 'Quote not found', 404);
  if (new Date(q.expires_at).getTime() < Date.now()) throw new ZyvaError('QUOTE_EXPIRED', 'Quote expired, request a new one', 409);

  if (!wallet?.privy_wallet_id) throw new ZyvaError('WALLET_NOT_READY', 'Wallet is not ready for trading yet', 409);

  const tradedMint = q.side === 'buy' ? q.token_out : q.token_in;
  const [, token] = await Promise.all([assertFeatureOn('trading', tradedMint), one<{ id: string; blocked: boolean }>('SELECT id, blocked FROM tokens WHERE address=$1', [tradedMint])]);
  if (!token || token.blocked) throw new ZyvaError('TOKEN_BLOCKED', 'This token is blocked for safety reasons', 403);

  // One order per quote (UNIQUE(quote_id)): a retried tap can never double-trade.
  const inserted = await one<{ id: string }>(
    `INSERT INTO orders (user_id, wallet_id, quote_id, side, status, slippage_bps) VALUES ($1,$2,$3,$4,'quoted',$5)
     ON CONFLICT (quote_id) DO NOTHING RETURNING id`,
    [userId, wallet.id, q.id, q.side, q.slippage_bps],
  );
  if (!inserted) {
    const ex = await one<{ id: string; status: OrderStatus; tx_hash: string | null }>('SELECT id, status, tx_hash FROM orders WHERE quote_id=$1', [q.id]);
    return { orderId: ex!.id, status: ex!.status, txHash: ex!.tx_hash ?? '' };
  }
  const orderId = inserted.id;
  const transitionP = query('INSERT INTO order_transitions (order_id, from_status, to_status) VALUES ($1,NULL,$2)', [orderId, 'quoted']); transitionP.catch(() => undefined);

  const user = new PublicKey(wallet.address);
  const feeAmount = BigInt(q.fee_amount);
  const feeAsset = q.fee_asset;
  const feeOwnerStr = env.feeAccount;
  if (!feeOwnerStr) return reject(orderId, 'FEE_ACCOUNT_NOT_CONFIGURED', 'Fee account is not configured', 500);
  const feeOwner = new PublicKey(feeOwnerStr);
  const conn = connection();

  const isPump = (q.route as any)?.venue === 'pump';
  // Re-validate price (has the market moved by more than the user's slippage since the quote?). Started now and checked before anything is signed,
  // so it runs alongside building the transaction instead of in front of it.
  const revalidate = async (): Promise<[string, string, number] | null> => {
    try {
      const swapIn = q.side === 'buy' ? BigInt(q.amount_in) - feeAmount : BigInt(q.amount_in);
      const quotedOut = BigInt(q.route.outAmount);
      const floor = (quotedOut * BigInt(10_000 - q.slippage_bps)) / 10_000n;
      const freshOut = isPump
        ? (await pumpQuote({ mint: tradedMint, side: q.side, amountIn: swapIn, slippageBps: q.slippage_bps })).outAmount
        : BigInt((await getQuote({ inputMint: q.token_in, outputMint: q.token_out, amount: swapIn, slippageBps: q.slippage_bps })).outAmount);
      if (freshOut < floor) return ['SLIPPAGE_EXCEEDED', 'Price moved beyond your slippage tolerance', 409];
    } catch (e: any) {
      if (e instanceof ZyvaError && e.code === 'NO_ROUTE') return ['NO_ROUTE', e.message, 422];
      // router hiccup on the re-check: carry on, the on-chain slippage threshold still protects the user
    }
    return null;
  };
  const revalP = revalidate();
  // Network facts needed later, fetched now in one go: congestion-based priority fee, fee wallet balance, recent blockhash.
  const prefetch = Promise.all([
    isPump ? null : currentPriority(PRIORITY_FEE_CAP_LAMPORTS),
    feeAsset === 'SOL' ? conn.getBalance(feeOwner).catch(() => null) : null,
    conn.getLatestBlockhash('confirmed'),
  ]);
  revalP.catch(() => undefined); prefetch.catch(() => undefined);

  // Build: the swap instructions (Jupiter, or Pump.fun's curve) + the Zyva fee leg in the same atomic transaction.
  let ixs: Awaited<ReturnType<typeof getSwapInstructions>>;
  if (isPump) {
    try {
      const swapIn = q.side === 'buy' ? BigInt(q.amount_in) - feeAmount : BigInt(q.amount_in);
      const built = await pumpTradeInstructions({ mint: tradedMint, side: q.side, user, amountIn: swapIn, slippageBps: q.slippage_bps });
      const cb = built.ixs.filter((i) => i.programId.toBase58() === 'ComputeBudget111111111111111111111111111111');
      const rest = built.ixs.filter((i) => !cb.includes(i));
      ixs = { computeBudget: cb, setup: rest.slice(0, -1), swap: rest[rest.length - 1], cleanup: null, lookupTables: [] } as any;
    } catch (e: any) {
      return reject(orderId, e.code ?? 'PUMP_TRADE_FAILED', e.message ?? 'Could not build the Pump.fun trade');
    }
  } else {
    const pf = (await prefetch)[0]!; // fee tracks network congestion, never above the cap
    ixs = await getSwapInstructions({ quote: q.route, userPublicKey: wallet.address, maxPriorityLamports: pf.maxLamports, priorityLevel: pf.level });
  }
  const qa = QUOTE_ASSETS[feeAsset];
  let feeLeg = feeAmount; // what actually moves to the fee wallet (equals the quoted fee, except for a one-time seed below)
  let feeIx: TransactionInstruction;
  let feeSetup: TransactionInstruction | null = null;
  let feeTokenAccount: string | undefined;
  if (feeAsset === 'SOL') {
    // A brand-new fee wallet can't receive less than the rent-exempt minimum (~0.00089 SOL). Catch it with a clear message, not a raw simulation error.
    const feeBal = (await prefetch)[1];
    if (feeBal !== null && BigInt(feeBal) + feeAmount < 890_880n) {
      // One-time: the very first fee also tops the empty fee wallet up to the rent minimum (at most ~0.0009 SOL, about $0.07), then never again.
      if (process.env.FEE_WALLET_AUTOSEED === '0') {
        console.error(`[orders] FEE WALLET NOT FUNDED: ${feeOwnerStr} holds ${feeBal} lamports. Send it ~0.005 SOL once.`);
        return reject(orderId, 'FEE_WALLET_UNFUNDED', 'Trading is temporarily unavailable. Please try again shortly.', 503);
      }
      feeLeg = 890_880n - BigInt(feeBal);
      console.warn(`[orders] seeding fee wallet ${feeOwnerStr}: first fee leg is ${feeLeg} lamports`);
    }
    feeIx = SystemProgram.transfer({ fromPubkey: user, toPubkey: feeOwner, lamports: feeLeg });
  } else {
    const mint = new PublicKey(qa.mint);
    const from = getAssociatedTokenAddressSync(mint, user, true);
    const to = getAssociatedTokenAddressSync(mint, feeOwner, true);
    feeTokenAccount = to.toBase58();
    feeIx = createTransferCheckedInstruction(from, mint, to, user, feeAmount, qa.decimals);
    // If the fee wallet has never held this coin it has no token account yet, and the transfer would fail. This creates it only when missing (no-op otherwise).
    feeSetup = createAssociatedTokenAccountIdempotentInstruction(user, to, feeOwner, mint);
  }
  const body = [...ixs.setup, ixs.swap, ...(ixs.cleanup ? [ixs.cleanup] : [])];
  // buys: fee comes out of the INPUT asset before the swap; sells: out of the OUTPUT asset after it
  const ordered = q.side === 'buy' ? [...(feeSetup ? [feeSetup] : []), feeIx, ...body] : [...(feeSetup ? [feeSetup] : []), ...body, feeIx];
  const all = [...ixs.computeBudget, ...ordered];

  try {
    guardInstructions(all, {
      user: wallet.address, feeAccount: feeOwnerStr, feeTokenAccount,
      userWsolAta: getAssociatedTokenAddressSync(new PublicKey(WSOL_MINT), user, true).toBase58(),
      extraPrograms: isPump ? [PUMP_PROGRAM] : undefined,
    });
  } catch (e: any) {
    return reject(orderId, e.code ?? 'UNEXPECTED_INSTRUCTION', e.message);
  }

  const luts = (await Promise.all(ixs.lookupTables.map((addr) => memo(`lut:${addr}`, 300_000, () => conn.getAddressLookupTable(new PublicKey(addr)))))).flatMap((r) => (r.value ? [r.value] : []));
  const { blockhash, lastValidBlockHeight } = (await prefetch)[2];
  const bad = await revalP;
  if (bad) return reject(orderId, bad[0], bad[1], bad[2]);
  await transitionP;
  const msg = new TransactionMessage({ payerKey: user, recentBlockhash: blockhash, instructions: all }).compileToV0Message(luts);
  const unsigned = new VersionedTransaction(msg);

  // SIMULATE BEFORE SIGNING. No bypass flag. On revert nothing is signed.
  const sim = await conn.simulateTransaction(unsigned, { sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed' });
  if (sim.value.err) {
    const hint = (sim.value.logs ?? []).slice(-3).join(' | ');
    console.error('[simulation failed]', orderId, JSON.stringify(sim.value.err), hint);   // the technical detail stays in our logs; the user sees plain words
    return reject(orderId, 'SIMULATION_FAILED', friendlyMessage(`Simulation failed: ${JSON.stringify(sim.value.err)} ${hint}`));
  }

  let signed: VersionedTransaction;
  try {
    signed = await signSolanaTransaction(wallet.privy_wallet_id, unsigned);
  } catch (e: any) {
    return reject(orderId, 'SIGNING_REJECTED', 'Signing was refused by the wallet policy', 403);
  }
  const sig = bs58.encode(signed.signatures[0]);

  // Persist the signature BEFORE broadcasting so a crash after send can still be tracked.
  await transition(orderId, 'quoted', 'submitted', 'broadcast', {
    tx_hash: sig, blockhash, last_valid_block_height: lastValidBlockHeight,
    signed_tx: Buffer.from(signed.serialize()).toString('base64'), fee_leg_amount: feeLeg.toString(),
  });
  await conn.sendRawTransaction(signed.serialize(), { skipPreflight: true, maxRetries: 0 }).catch((e) => {
    console.error('[orders] initial send failed, tracker will rebroadcast', orderId, e?.message);
  });
  return { orderId, status: 'submitted', txHash: sig };
}
