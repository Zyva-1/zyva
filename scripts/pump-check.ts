/**
 * Pump.fun bonding-curve diagnostic. READ-ONLY: it never signs or sends anything.
 *
 *   npx tsx scripts/pump-check.ts <token mint> <your Solana wallet address>
 *
 * The wallet must hold a little SOL (about 0.02) so the simulation has something to spend; it is only simulated.
 * It reads the token's curve, then simulates a 0.01 SOL buy built three different ways (Pump's v1, v2 and v3 buy
 * instructions) and prints which ones the live program accepts. That tells us which one Zyva must use.
 */
import fs from 'node:fs';
import path from 'node:path';
// @ts-ignore bn.js ships no types; it is only used to build amounts for the Pump SDK
import BN from 'bn.js';
import { ComputeBudgetProgram, Connection, PublicKey, TransactionMessage, VersionedTransaction, type TransactionInstruction } from '@solana/web3.js';
import { NATIVE_MINT } from '@solana/spl-token';
import { OnlinePumpSdk, PUMP_SDK as PUMP_SDK_TYPED, getBuyTokenAmountFromSolAmount as quoteBuy, getBuyV3TokenAmountFromQuoteAmount as quoteBuyV3 } from '@pump-fun/pump-sdk';

// The SDK brings its own copy of @solana/web3.js, so its types do not line up with ours; it works the same at runtime.
/* eslint-disable @typescript-eslint/no-explicit-any */
const PUMP_SDK: any = PUMP_SDK_TYPED;
const getBuyTokenAmountFromSolAmount: any = quoteBuy;
const getBuyV3TokenAmountFromQuoteAmount: any = quoteBuyV3;

for (const f of ['.env.local', '.env']) {
  const p = path.join(process.cwd(), f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const [mintArg, walletArg] = process.argv.slice(2);
if (!mintArg || !walletArg) { console.error('Usage: npx tsx scripts/pump-check.ts <token mint> <your Solana wallet address>'); process.exit(1); }
const rpc = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
const conn = new Connection(rpc, 'confirmed');
const mint = new PublicKey(mintArg);
const user = new PublicKey(walletArg);
const SPEND: any = new BN(10_000_000); // 0.01 SOL

const short = (s: string) => (s.length > 300 ? s.slice(0, 300) + '…' : s);

async function simulate(label: string, build: () => Promise<TransactionInstruction[]>) {
  try {
    const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }), ...(await build())];
    const { blockhash } = await conn.getLatestBlockhash('confirmed');
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: user, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message());
    const sim = await conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed' });
    const programs = [...new Set(ixs.map((i) => i.programId.toBase58()))];
    if (sim.value.err) console.log(`  ✗ ${label}: FAILED  ${short(JSON.stringify(sim.value.err))}\n      last logs: ${short((sim.value.logs ?? []).slice(-3).join(' | '))}`);
    else console.log(`  ✓ ${label}: OK  (${sim.value.unitsConsumed} compute units)\n      programs used: ${programs.join(', ')}`);
    return !sim.value.err;
  } catch (e) {
    console.log(`  ✗ ${label}: could not build  ${short(String((e as Error).message))}`);
    return false;
  }
}

async function main() {
  console.log(`RPC: ${rpc.replace(/(api-key|key)=[^&]+/i, '$1=…')}`);
  console.log(`Token: ${mint.toBase58()}`);
  const mintInfo = await conn.getAccountInfo(mint);
  if (!mintInfo) { console.log('That mint does not exist on chain.'); return; }
  const tokenProgram = mintInfo.owner;
  console.log(`Token program: ${tokenProgram.toBase58()}`);
  console.log(`Wallet SOL: ${Number(await conn.getBalance(user)) / 1e9}`);

  const sdk: any = new (OnlinePumpSdk as any)(conn);
  let curve: any;
  try { curve = await sdk.fetchBondingCurve(mint); }
  catch (e) { console.log(`No Pump.fun bonding curve for this token (${(e as Error).message}). It is not a Pump.fun curve token, or it has no curve account.`); return; }
  console.log(`Curve: complete=${curve.complete}  mayhem=${curve.isMayhemMode}  quoteMint=${curve.quoteMint.toBase58()}  creator=${curve.creator.toBase58()}`);
  console.log(`Reserves: virtualToken=${curve.virtualTokenReserves.toString()}  virtualQuote=${curve.virtualQuoteReserves.toString()}  supply=${curve.tokenTotalSupply.toString()}`);
  if (curve.complete) { console.log('This token has graduated. It trades on PumpSwap, so Jupiter should route it. Nothing to do here.'); return; }

  const [global, feeConfig, state]: any[] = await Promise.all([sdk.fetchGlobal(), sdk.fetchFeeConfig(), sdk.fetchBuyState(mint, user, tokenProgram)]);
  const { bondingCurve, bondingCurveAccountInfo, associatedUserAccountInfo, quoteTokenProgram, curveBaseTokenBalance } = state as any;
  const tokensOut = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: bondingCurve.tokenTotalSupply, bondingCurve, amount: SPEND, quoteMint: NATIVE_MINT });
  console.log(`Quote: 0.01 SOL buys about ${tokensOut.toString()} base units of the token`);

  console.log('\nSimulating a 0.01 SOL buy (nothing is sent):');
  const results: Record<string, boolean> = {};
  results.v1 = await simulate('v1  buyInstructions', () => PUMP_SDK.buyInstructions({ global, bondingCurveAccountInfo, bondingCurve, associatedUserAccountInfo, mint, user, amount: tokensOut, solAmount: SPEND, slippage: 1, tokenProgram }));
  results.v2 = await simulate('v2  buyV2Instructions', () => PUMP_SDK.buyV2Instructions({ global, bondingCurveAccountInfo, bondingCurve, associatedUserAccountInfo, mint, user, amount: tokensOut, quoteAmount: SPEND, slippage: 1, tokenProgram, quoteTokenProgram }));
  results.v3 = await simulate('v3  buyExactQuoteInV3Instructions', () => PUMP_SDK.buyExactQuoteInV3Instructions({
    bondingCurve, associatedUserAccountInfo, mint, user, quoteAmount: SPEND, slippage: 1, tokenProgram, quoteTokenProgram,
    amount: getBuyV3TokenAmountFromQuoteAmount({ global, feeConfig, mintSupply: bondingCurve.tokenTotalSupply, bondingCurve, amount: SPEND, curveBaseTokenBalance }),
  }));

  const ok = Object.entries(results).filter(([, v]) => v).map(([k]) => k);
  console.log(`\nSummary: ${ok.length ? `works with ${ok.join(', ')}` : 'none of the three worked. Copy this whole output and send it back.'}`);
}
main().catch((e) => { console.error('Script error:', e); process.exit(1); });
