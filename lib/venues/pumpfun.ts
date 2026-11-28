import { PublicKey } from '@solana/web3.js';
import { connection } from '@/lib/solana/connection';

/**
 * Pump.fun bonding-curve detection (read-only).
 * A token that has just launched on Pump.fun has no normal trading pool yet: it trades on Pump's own bonding curve,
 * which Jupiter cannot route. After it "graduates" it moves to a normal pool (PumpSwap) and Jupiter can route it.
 *  - 'live'      still on the curve (Jupiter cannot route it)
 *  - 'graduated' left the curve (use Jupiter)
 *  - 'none'      not a Pump.fun curve token, or we could not tell
 */
export type PumpStatus = 'live' | 'graduated' | 'none';

// The SDK carries its own copy of @solana/web3.js, so its types differ from ours; it behaves the same at runtime.
/* eslint-disable @typescript-eslint/no-explicit-any */
export async function pumpCurveStatus(mint: string): Promise<PumpStatus> {
  try {
    // Loaded lazily: the SDK is heavy and only needed when a swap has no Jupiter route.
    const { PUMP_SDK, bondingCurvePda } = await import('@pump-fun/pump-sdk');
    const pda = (bondingCurvePda as any)(new PublicKey(mint));
    const info = await connection().getAccountInfo(pda);
    if (!info) return 'none';
    const curve = (PUMP_SDK as any).decodeBondingCurveNullable(info);
    if (!curve) return 'none';
    return curve.complete ? 'graduated' : 'live';
  } catch {
    return 'none';
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Trading on the curve. Only used when Jupiter has no route and the token is still on Pump.fun's bonding curve.
// SOL is the only pay/receive asset here. Every transaction is still simulated before signing, and the program allowlist
// and fee-leg checks in lib/orders apply exactly as for Jupiter swaps.
// ---------------------------------------------------------------------------------------------------------------------
import { ComputeBudgetProgram, TransactionMessage, VersionedTransaction, type TransactionInstruction } from '@solana/web3.js';
import { NATIVE_MINT } from '@solana/spl-token';
import { kv } from '@/lib/redis';
import { ZyvaError } from '@/types';

/** Pump.fun's bonding-curve program. Must also be allowed in the Privy signing policy. */
export const PUMP_PROGRAM_ADDRESS = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';

async function loadSdk(): Promise<any> {
  return import('@pump-fun/pump-sdk');
}
const bn = async (v: bigint) => { const BN = (await import('bn.js' as any)).default ?? (await import('bn.js' as any)); return new BN(v.toString()); };

export interface PumpQuote { outAmount: bigint; minOut: bigint; priceImpactPct: string }

/** Quote a trade on the curve. buy: `amountIn` = lamports of SOL going into the curve (fee already removed). sell: `amountIn` = token base units. */
export async function pumpQuote(p: { mint: string; side: 'buy' | 'sell'; amountIn: bigint; slippageBps: number }): Promise<PumpQuote> {
  const sdk = await loadSdk();
  const online: any = new sdk.OnlinePumpSdk(connection());
  const mint = new PublicKey(p.mint);
  let curve: any;
  try { curve = await online.fetchBondingCurve(mint); } catch { throw new ZyvaError('NO_ROUTE', 'No route found for this token and size', 422); }
  if (curve.complete) throw new ZyvaError('NO_ROUTE', 'This token has left the Pump.fun curve; try again in a moment', 422);
  const [global, feeConfig] = await Promise.all([online.fetchGlobal(), online.fetchFeeConfig()]);
  const amount = await bn(p.amountIn);
  let out: bigint; let spot: number;
  const vTok = Number(curve.virtualTokenReserves.toString()), vQuote = Number(curve.virtualQuoteReserves?.toString?.() ?? curve.virtualSolReserves?.toString?.() ?? 0);
  if (p.side === 'buy') {
    out = BigInt(sdk.getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: curve.tokenTotalSupply, bondingCurve: curve, amount, quoteMint: NATIVE_MINT }).toString());
    spot = vQuote > 0 ? vTok / vQuote : 0;                                   // tokens per lamport
    const effective = Number(out) / Number(p.amountIn);
    var impact = spot > 0 ? Math.max(0, (1 - effective / spot) * 100) : 0;
  } else {
    out = BigInt(sdk.getSellSolAmountFromTokenAmount({ global, feeConfig, mintSupply: curve.tokenTotalSupply, bondingCurve: curve, amount }).toString());
    spot = vTok > 0 ? vQuote / vTok : 0;                                     // lamports per token
    const effective = Number(out) / Number(p.amountIn);
    var impact = spot > 0 ? Math.max(0, (1 - effective / spot) * 100) : 0;
  }
  if (out <= 0n) throw new ZyvaError('NO_ROUTE', 'No route found for this token and size', 422);
  return { outAmount: out, minOut: (out * BigInt(10_000 - p.slippageBps)) / 10_000n, priceImpactPct: String(impact / 100) };
}

/**
 * Build the instructions for a trade on the curve. Pump has shipped three generations of buy/sell instructions (v1, v2, v3).
 * We build each in turn and keep the first one the live program accepts in a simulation, so Zyva keeps working whichever
 * generation a given token's curve needs. If none works, nothing is signed and the user gets a clear message.
 */
export async function pumpTradeInstructions(p: { mint: string; side: 'buy' | 'sell'; user: PublicKey; amountIn: bigint; slippageBps: number }): Promise<{ ixs: TransactionInstruction[]; version: string }> {
  const sdk = await loadSdk();
  const conn = connection();
  const online: any = new sdk.OnlinePumpSdk(conn);
  const PUMP: any = sdk.PUMP_SDK;
  const mint = new PublicKey(p.mint);
  const mintInfo = await conn.getAccountInfo(mint);
  if (!mintInfo) throw new ZyvaError('TOKEN_NOT_FOUND', 'Token not found on chain', 404);
  const tokenProgram = mintInfo.owner;
  const slippage = p.slippageBps / 100; // the SDK takes percent
  const amount = await bn(p.amountIn);
  const [global, feeConfig] = await Promise.all([online.fetchGlobal(), online.fetchFeeConfig()]);

  const builders: [string, () => Promise<TransactionInstruction[]>][] = [];
  if (p.side === 'buy') {
    const st = await online.fetchBuyState(mint, p.user, tokenProgram);
    const { bondingCurve, bondingCurveAccountInfo, associatedUserAccountInfo, quoteTokenProgram, curveBaseTokenBalance } = st;
    const tokensOut = sdk.getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: bondingCurve.tokenTotalSupply, bondingCurve, amount, quoteMint: NATIVE_MINT });
    builders.push(
      ['v3', () => PUMP.buyExactQuoteInV3Instructions({ bondingCurve, associatedUserAccountInfo, mint, user: p.user, quoteAmount: amount, slippage, tokenProgram, quoteTokenProgram,
        amount: sdk.getBuyV3TokenAmountFromQuoteAmount({ global, feeConfig, mintSupply: bondingCurve.tokenTotalSupply, bondingCurve, amount, curveBaseTokenBalance }) })],
      ['v2', () => PUMP.buyV2Instructions({ global, bondingCurveAccountInfo, bondingCurve, associatedUserAccountInfo, mint, user: p.user, amount: tokensOut, quoteAmount: amount, slippage, tokenProgram, quoteTokenProgram })],
      ['v1', () => PUMP.buyInstructions({ global, bondingCurveAccountInfo, bondingCurve, associatedUserAccountInfo, mint, user: p.user, amount: tokensOut, solAmount: amount, slippage, tokenProgram })],
    );
  } else {
    const st = await online.fetchSellState(mint, p.user, tokenProgram);
    const { bondingCurve, bondingCurveAccountInfo, quoteTokenProgram } = st;
    const solOut = sdk.getSellSolAmountFromTokenAmount({ global, feeConfig, mintSupply: bondingCurve.tokenTotalSupply, bondingCurve, amount });
    builders.push(
      ['v3', () => PUMP.sellV3Instructions({ bondingCurve, mint, user: p.user, amount, quoteAmount: solOut, slippage, tokenProgram, quoteTokenProgram })],
      ['v2', () => PUMP.sellV2Instructions({ global, bondingCurveAccountInfo, bondingCurve, mint, user: p.user, amount, quoteAmount: solOut, slippage, tokenProgram, quoteTokenProgram })],
      ['v1', () => PUMP.sellInstructions({ global, bondingCurveAccountInfo, bondingCurve, mint, user: p.user, amount, solAmount: solOut, slippage, tokenProgram, mayhemMode: Boolean(bondingCurve.isMayhemMode), cashback: false })],
    );
  }
  // the version that worked last time goes first
  const last = await kv().get('pump:ver').catch(() => null);
  builders.sort((a, b) => (a[0] === last ? -1 : b[0] === last ? 1 : 0));

  const errors: string[] = [];
  for (const [version, build] of builders) {
    try {
      const body = await build();
      const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...body];
      const { blockhash } = await conn.getLatestBlockhash('confirmed');
      const tx = new VersionedTransaction(new TransactionMessage({ payerKey: p.user, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
      const sim = await conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed' });
      if (sim.value.err) { errors.push(`${version}: ${JSON.stringify(sim.value.err)}`); continue; }
      await kv().set('pump:ver', version, 600).catch(() => undefined);
      return { ixs, version };
    } catch (e: any) { errors.push(`${version}: ${String(e?.message ?? e).slice(0, 120)}`); }
  }
  throw new ZyvaError('PUMP_TRADE_FAILED', `Could not build a valid Pump.fun trade for this token (${errors.join(' | ').slice(0, 300)})`, 422);
}
