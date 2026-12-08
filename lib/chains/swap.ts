import { encodeFunctionData, parseAbi } from 'viem';
import { ZyvaError } from '@/types';
import { EVM_CHAIN_ID, evmAssets, isEvmChain } from '@/lib/chains/evm';
import { EVM } from '@/lib/chains/balances';
import { getAddress } from 'viem';
import { assertTradeChainOn, erc20Meta } from '@/lib/chains/evm-trade';
import { EVM_ADDRESS } from '@/lib/market-data/dexscreener';

/**
 * Swaps on Ethereum-style networks, including cross-chain, routed by LI.FI (it finds the best path across many exchanges and bridges).
 * Zyva's fee is charged by LI.FI inside the same transaction (LIFI_FEE, default 0.5%) and collected to the Zyva account registered with LI.FI.
 * The wallet signs and sends; Zyva never holds keys. Before anything is signed we check the transaction goes to LI.FI's own contract.
 */
export const LIFI_DIAMOND = '0x1231DEB6f5749EF6cE6943a275A1D3E7486F4EaE';
export const NATIVE = '0x0000000000000000000000000000000000000000';
const API = 'https://li.quest/v1';
const ERC20 = parseAbi(['function approve(address spender, uint256 amount) returns (bool)', 'function allowance(address owner, address spender) view returns (uint256)']);

export const swapFee = () => Number(process.env.LIFI_FEE ?? 0.005);
export const MIN_SWAP_USD = 5;
/** LI.FI's own id for Solana. You can swap INTO Solana from the Ethereum-style networks; the money lands in your Zyva Solana wallet. */
export const SOLANA_LIFI_ID = 1151111081099710;
const SOL_DEST: Record<string, { decimals: number; address: string }> = {
  SOL: { decimals: 9, address: '11111111111111111111111111111111' },
  USDC: { decimals: 6, address: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' },
};
export const lifiId = (chain: string) => (chain === 'solana' ? SOLANA_LIFI_ID : EVM_CHAIN_ID[chain]);

export function tokenOn(chain: string, symbol: string, destination = false) {
  if (destination && chain === 'solana') {
    const d = SOL_DEST[symbol];
    if (!d) throw new ZyvaError('UNSUPPORTED_ASSET', `${symbol} is not available on Solana for swaps`, 422);
    return { symbol, decimals: d.decimals, address: d.address, native: symbol === 'SOL' };
  }
  if (!isEvmChain(chain)) throw new ZyvaError('UNSUPPORTED_CHAIN', `Swaps on ${chain} are not available`, 422);
  const a = evmAssets(chain).find((x) => x.symbol === symbol);
  if (!a) throw new ZyvaError('UNSUPPORTED_ASSET', `${symbol} is not available on ${chain}`, 422);
  return { symbol, decimals: a.decimals, address: a.contract ?? NATIVE, native: !a.contract };
}

export interface ResolvedToken { symbol: string; decimals: number; address: string; native: boolean }
/** A listed coin by symbol (ETH, USDC…), or any coin by its contract address on a network an admin has switched on. */
export async function resolveToken(chain: string, key: string, destination = false): Promise<ResolvedToken> {
  if (!EVM_ADDRESS.test(key)) return tokenOn(chain, key, destination);
  await assertTradeChainOn(chain);
  const listed = evmAssets(chain).find((x) => x.contract?.toLowerCase() === key.toLowerCase());
  if (listed) return { symbol: listed.symbol, decimals: listed.decimals, address: listed.contract!, native: false };
  const m = await erc20Meta(chain, key);
  return { symbol: m.symbol, decimals: m.decimals, address: getAddress(key), native: false };
}

export async function lifi<T>(path: string): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (process.env.LIFI_API_KEY) headers['x-lifi-api-key'] = process.env.LIFI_API_KEY;
  const r = await fetch(API + path, { headers, signal: AbortSignal.timeout(15_000) });
  const j = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) throw new ZyvaError('NO_ROUTE', j?.message ? String(j.message).slice(0, 200) : 'No route found for that swap', r.status === 404 ? 404 : 502);
  return j as T;
}

export interface SwapQuote {
  fromChain: string; toChain: string; fromSymbol: string; toSymbol: string; fromToken?: string; toToken?: string; fromAmount: string; toAmount: string; toAmountMin: string; toDecimals: number;
  usdIn: number; usdOut: number; feeUsd: number; gasUsd: number; tool: string; etaSec: number;
  tx: { chainId: number; to: string; data: string; value: string };
  approval: { to: string; data: string } | null;
}

export async function quoteSwap(a: { fromChain: string; toChain: string; fromSymbol: string; toSymbol: string; amount: bigint; wallet: string; toWallet?: string; slippage?: number }): Promise<SwapQuote> {
  const from = await resolveToken(a.fromChain, a.fromSymbol), to = await resolveToken(a.toChain, a.toSymbol, true);
  if (!isEvmChain(a.fromChain)) throw new ZyvaError('UNSUPPORTED_CHAIN', 'Swaps start from an Ethereum-style network', 422);
  if (a.fromChain === a.toChain && from.address === to.address) throw new ZyvaError('INVALID_SWAP', 'Pick two different coins', 422);
  const p = new URLSearchParams({
    fromChain: String(lifiId(a.fromChain)), toChain: String(lifiId(a.toChain)), fromToken: from.address, toToken: to.address,
    fromAmount: a.amount.toString(), fromAddress: a.wallet, toAddress: a.toWallet ?? a.wallet, slippage: String(a.slippage ?? 0.01), integrator: process.env.LIFI_INTEGRATOR ?? 'zyva', fee: String(swapFee()), order: 'CHEAPEST',
  });
  const q = await lifi<any>(`/quote?${p}`);
  const r = q.transactionRequest;
  if (!r || String(r.to).toLowerCase() !== LIFI_DIAMOND.toLowerCase()) throw new ZyvaError('UNSAFE_ROUTE', 'The route did not pass our safety check, so it was not offered', 502);
  if (Number(r.chainId) !== EVM_CHAIN_ID[a.fromChain]) throw new ZyvaError('UNSAFE_ROUTE', 'The route is for a different network', 502);
  if (r.from && String(r.from).toLowerCase() !== a.wallet.toLowerCase()) throw new ZyvaError('UNSAFE_ROUTE', 'The route is for a different wallet', 502);
  const est = q.estimate ?? {};
  const value = BigInt(r.value ?? 0);
  if (from.native ? value > a.amount * 101n / 100n + 10n ** 16n : value !== 0n) throw new ZyvaError('UNSAFE_ROUTE', 'The route asks for more than you entered', 502);
  const feeUsd = (est.feeCosts ?? []).reduce((n: number, f: any) => n + Number(f.amountUSD ?? 0), 0);
  const gasUsd = (est.gasCosts ?? []).reduce((n: number, f: any) => n + Number(f.amountUSD ?? 0), 0);
  return {
    fromChain: a.fromChain, toChain: a.toChain, fromSymbol: from.symbol, toSymbol: to.symbol, fromToken: from.address, toToken: to.address, fromAmount: a.amount.toString(), toAmount: String(est.toAmount ?? '0'), toAmountMin: String(est.toAmountMin ?? '0'), toDecimals: to.decimals,
    usdIn: Number(est.fromAmountUSD ?? 0), usdOut: Number(est.toAmountUSD ?? 0), feeUsd, gasUsd, tool: String(q.toolDetails?.name ?? q.tool ?? 'LI.FI'), etaSec: Number(est.executionDuration ?? 0),
    tx: { chainId: Number(r.chainId), to: r.to, data: r.data, value: '0x' + value.toString(16) },
    approval: null,
  };
}

async function rpc<T>(chain: string, method: string, params: unknown[]): Promise<T> {
  const r = await fetch(EVM[chain].rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000) });
  const j = (await r.json()) as { result?: T; error?: { message: string } };
  if (j.error) throw new Error(j.error.message);
  return j.result as T;
}

/** If the coin being sold is a token (not the network coin), the router must be allowed to move it first. Returns the approval to send, or null. */
export async function approvalFor(chain: string, symbol: string, owner: string, amount: bigint): Promise<{ to: string; data: string } | null> {
  const t = await resolveToken(chain, symbol);
  if (t.native) return null;
  const data = encodeFunctionData({ abi: ERC20, functionName: 'allowance', args: [owner as `0x${string}`, LIFI_DIAMOND as `0x${string}`] });
  const have = BigInt(await rpc<string>(chain, 'eth_call', [{ to: t.address, data }, 'latest']));
  if (have >= amount) return null;
  // Approve exactly this amount (not "unlimited"): safer if the router is ever compromised.
  return { to: t.address, data: encodeFunctionData({ abi: ERC20, functionName: 'approve', args: [LIFI_DIAMOND as `0x${string}`, amount] }) };
}

export async function swapStatus(fromChain: string, toChain: string, hash: string): Promise<'confirmed' | 'failed' | 'pending'> {
  try {
    const j = await lifi<{ status: string }>(`/status?txHash=${hash}&fromChain=${lifiId(fromChain)}&toChain=${lifiId(toChain)}`);
    if (j.status === 'DONE') return 'confirmed';
    if (j.status === 'FAILED' || j.status === 'INVALID') return 'failed';
    return 'pending';
  } catch { return 'pending'; }
}
