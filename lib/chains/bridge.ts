import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
import { ZyvaError } from '@/types';
import { connection } from '@/lib/solana/connection';
import { USDC_MINT, USDT_MINT } from '@/lib/solana/constants';
import { evmAssets, isEvmChain } from '@/lib/chains/evm';
import { lifi, lifiId, swapFee, NATIVE } from '@/lib/chains/swap';

/**
 * "Withdraw to another network": the coin is moved out of the user's Solana wallet and delivered, already converted, to an address on
 * an Ethereum-style network (e.g. USDT on Solana -> USDT on BNB Smart Chain). LI.FI finds the bridge. The user signs with their own wallet;
 * Zyva never holds keys. Because we cannot read a bridge's instructions, the safety check is the SIMULATED RESULT: the signed transaction may
 * take at most the amount entered from the user's token account, and at most a few cents of SOL.
 */
export const SOLANA_LIFI = 1151111081099710;
const SOURCE: Record<string, { mint: string; decimals: number }> = { USDC: { mint: USDC_MINT, decimals: 6 }, USDT: { mint: USDT_MINT, decimals: 6 } };
export const MAX_SOL_SPENT_LAMPORTS = 20_000_000n; // network fees + any account rent the route needs
export const MIN_SOL_TO_BRIDGE_LAMPORTS = 5_000_000n;
export const bridgeMinUsd = () => Number(process.env.BRIDGE_MIN_USD ?? 2);
/** Highest share of the amount that fees may take before we refuse and ask for more. */
export const MAX_FEE_SHARE = 0.5;

export function canBridge(toChain: string, symbol: string): boolean {
  return isEvmChain(toChain) && symbol in SOURCE && evmAssets(toChain).some((a) => a.symbol === symbol);
}
export const sourceOf = (symbol: string) => SOURCE[symbol];

export interface BridgeQuote {
  toChain: string; symbol: string; fromAmount: string; toAmount: string; toAmountMin: string; toDecimals: number;
  usdIn: number; usdOut: number; feeUsd: number; gasUsd: number; costUsd: number; tool: string; etaSec: number; unsignedB64: string;
}

export async function quoteBridge(a: { owner: string; toChain: string; symbol: string; amount: bigint; toAddress: string }): Promise<BridgeQuote> {
  if (!canBridge(a.toChain, a.symbol)) throw new ZyvaError('UNSUPPORTED_ASSET', `${a.symbol} cannot be sent to ${a.toChain} from Solana`, 422);
  const src = SOURCE[a.symbol];
  const dest = evmAssets(a.toChain).find((x) => x.symbol === a.symbol)!;
  const base = {
    fromChain: String(SOLANA_LIFI), toChain: String(lifiId(a.toChain)), fromToken: src.mint, toToken: dest.contract ?? NATIVE,
    fromAmount: a.amount.toString(), fromAddress: a.owner, toAddress: a.toAddress, slippage: '0.01', integrator: process.env.LIFI_INTEGRATOR ?? 'zyva', order: 'CHEAPEST',
  };
  let q: any;
  try { q = await lifi<any>(`/quote?${new URLSearchParams({ ...base, fee: String(swapFee()) })}`); }
  catch (e: any) {
    // Zyva's fee on a Solana route needs the integrator to be set up for it with LI.FI; if they refuse the fee, still deliver the withdrawal (no Zyva fee).
    if (e?.code !== 'NO_ROUTE') throw e;
    q = await lifi<any>(`/quote?${new URLSearchParams(base)}`);
  }
  const data = q?.transactionRequest?.data;
  if (typeof data !== 'string' || data.length < 100) throw new ZyvaError('NO_ROUTE', 'No route found for that withdrawal', 502);
  const est = q.estimate ?? {};
  const feeUsd = (est.feeCosts ?? []).reduce((n: number, f: any) => n + Number(f.amountUSD ?? 0), 0);
  const gasUsd = (est.gasCosts ?? []).reduce((n: number, f: any) => n + Number(f.amountUSD ?? 0), 0);
  const usdIn = Number(est.fromAmountUSD ?? 0), usdOut = Number(est.toAmountUSD ?? 0);
  const costUsd = Math.max(0, usdIn - usdOut) + gasUsd;
  if (usdIn > 0 && usdIn < bridgeMinUsd()) throw new ZyvaError('AMOUNT_TOO_SMALL', `Sending to another network needs at least $${bridgeMinUsd()}`, 422);
  if (usdIn > 0 && costUsd / usdIn > MAX_FEE_SHARE) {
    throw new ZyvaError('AMOUNT_TOO_SMALL', `Fees would take about $${costUsd.toFixed(2)} of your $${usdIn.toFixed(2)}. Try a larger amount, or withdraw on Solana instead.`, 422);
  }
  return {
    toChain: a.toChain, symbol: a.symbol, fromAmount: a.amount.toString(), toAmount: String(est.toAmount ?? '0'), toAmountMin: String(est.toAmountMin ?? '0'), toDecimals: dest.decimals,
    usdIn, usdOut, feeUsd, gasUsd, costUsd, tool: String(q.toolDetails?.name ?? q.tool ?? 'LI.FI'), etaSec: Number(est.executionDuration ?? 0), unsignedB64: data,
  };
}

const u64 = (b: Buffer) => b.readBigUInt64LE(64);

/** Refuses anything that could take more than the user asked to send. Returns the verified message (base64) to store and later compare with what is signed. */
export async function verifyBridgeTx(unsignedB64: string, owner: string, symbol: string, amount: bigint): Promise<string> {
  const src = SOURCE[symbol];
  const ownerKey = new PublicKey(owner);
  let tx: VersionedTransaction;
  try { tx = VersionedTransaction.deserialize(Buffer.from(unsignedB64, 'base64')); } catch { throw new ZyvaError('UNSAFE_ROUTE', 'The route could not be read, so it was not offered', 502); }
  if (tx.message.header.numRequiredSignatures !== 1 || !tx.message.staticAccountKeys[0].equals(ownerKey)) throw new ZyvaError('UNSAFE_ROUTE', 'The route needs other signers, so it was not offered', 502);
  const ata = getAssociatedTokenAddressSync(new PublicKey(src.mint), ownerKey, true);
  const c = connection();
  const [preAcc, preSol, sim] = await Promise.all([
    c.getAccountInfo(ata), c.getBalance(ownerKey),
    c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: 'processed', accounts: { encoding: 'base64', addresses: [ata.toBase58(), ownerKey.toBase58()] } }),
  ]);
  if (sim.value.err) throw new ZyvaError('SIMULATION_FAILED', 'The route failed a safety test run, so it was not offered. Try again.', 502);
  const post = sim.value.accounts?.[0], postOwner = sim.value.accounts?.[1];
  const preTok = preAcc ? u64(preAcc.data as Buffer) : 0n;
  const postTok = post?.data?.[0] ? u64(Buffer.from(post.data[0], 'base64')) : preTok;
  const spent = preTok - postTok;
  if (spent <= 0n || spent > amount) throw new ZyvaError('UNSAFE_ROUTE', 'The route would take a different amount than you entered, so it was not offered', 502);
  const solSpent = BigInt(preSol) - BigInt(postOwner?.lamports ?? preSol);
  if (solSpent > MAX_SOL_SPENT_LAMPORTS) throw new ZyvaError('UNSAFE_ROUTE', 'The route would use too much SOL, so it was not offered', 502);
  return Buffer.from(tx.message.serialize()).toString('base64');
}
