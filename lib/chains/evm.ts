import { encodeFunctionData, parseAbi, getAddress, isAddress } from 'viem';
import { EVM } from '@/lib/chains/balances';
import { ZyvaError } from '@/types';

/** Numeric chain ids for the EVM networks Zyva supports. */
export const EVM_CHAIN_ID: Record<string, number> = { ethereum: 1, base: 8453, arbitrum: 42161, optimism: 10, polygon: 137, bsc: 56, avalanche: 43114 };
export const isEvmChain = (c: string) => c in EVM_CHAIN_ID;

const ERC20 = parseAbi(['function transfer(address to, uint256 value) returns (bool)']);
const NATIVE_DECIMALS = 18;

export interface EvmAsset { symbol: string; decimals: number; contract: string | null }

/** Coins that can be sent on an EVM network: its own coin plus the listed tokens. */
export function evmAssets(chain: string): EvmAsset[] {
  const c = EVM[chain];
  if (!c) return [];
  return [{ symbol: c.native, decimals: NATIVE_DECIMALS, contract: null }, ...c.tokens.map((t) => ({ symbol: t.s, decimals: t.d, contract: t.a }))];
}
export function evmAsset(chain: string, symbol: string): EvmAsset {
  const a = evmAssets(chain).find((x) => x.symbol === symbol);
  if (!a) throw new ZyvaError('UNSUPPORTED_ASSET', `${symbol} cannot be sent on ${chain}`, 422);
  return a;
}

export function validateEvmAddress(to: string, from: string): string {
  if (!/^0x[0-9a-fA-F]{40}$/.test(to) || !isAddress(to, { strict: false })) throw new ZyvaError('INVALID_ADDRESS', 'That is not a valid Ethereum-style address', 422);
  // Mixed-case addresses carry a checksum: a typo in one fails it. All-lower or all-upper has no checksum to check.
  const body = to.slice(2);
  if (body !== body.toLowerCase() && body !== body.toUpperCase() && !isAddress(to, { strict: true })) throw new ZyvaError('INVALID_ADDRESS', 'Address checksum does not match, check for a typo', 422);
  if (/^0x0{40}$/.test(to)) throw new ZyvaError('INVALID_ADDRESS', 'That is the burn address', 422);
  if (to.toLowerCase() === from.toLowerCase()) throw new ZyvaError('INVALID_ADDRESS', 'Cannot withdraw to your own Zyva wallet', 422);
  return getAddress(to);
}

export interface EvmTxRequest { chainId: number; to: string; value: string; data?: string }

/** The exact transaction the client signs. Native: plain value transfer. Token: ERC-20 transfer(to, amount). */
export function buildEvmTransfer(chain: string, asset: EvmAsset, to: string, amount: bigint): EvmTxRequest {
  const chainId = EVM_CHAIN_ID[chain];
  if (!asset.contract) return { chainId, to, value: '0x' + amount.toString(16) };
  return { chainId, to: asset.contract, value: '0x0', data: encodeFunctionData({ abi: ERC20, functionName: 'transfer', args: [to as `0x${string}`, amount] }) };
}

async function rpc<T>(chain: string, method: string, params: unknown[]): Promise<T> {
  const r = await fetch(EVM[chain].rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000) });
  const j = (await r.json()) as { result?: T; error?: { message: string } };
  if (j.error) throw new Error(j.error.message);
  return j.result as T;
}

/** Look a submitted transaction up on chain and check it is exactly the transfer we asked for. Retries because a new tx takes a moment to be visible. */
export async function verifyEvmTransfer(chain: string, hash: string, expect: { from: string; req: EvmTxRequest }): Promise<void> {
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new ZyvaError('INVALID_TX', 'Not a transaction hash', 422);
  type Tx = { from: string; to: string | null; value: string; input: string };
  let found: Tx | null = null;
  for (let i = 0; i < 6 && !found; i++) {
    found = await rpc<Tx | null>(chain, 'eth_getTransactionByHash', [hash]).catch(() => null);
    if (!found) await new Promise((r) => setTimeout(r, 1500));
  }
  const t = found;
  if (!t) throw new ZyvaError('TX_NOT_FOUND', 'The network has not seen that transaction yet', 409);
  const ok = t.from.toLowerCase() === expect.from.toLowerCase()
    && (t.to ?? '').toLowerCase() === expect.req.to.toLowerCase()
    && BigInt(t.value) === BigInt(expect.req.value)
    && (t.input === '0x' ? !expect.req.data : (expect.req.data ?? '0x').toLowerCase() === t.input.toLowerCase());
  if (!ok) throw new ZyvaError('TX_MISMATCH', 'That transaction does not match this withdrawal', 422);
}

/** 'confirmed' | 'failed' | 'pending' for a hash. */
export async function evmReceiptStatus(chain: string, hash: string): Promise<'confirmed' | 'failed' | 'pending'> {
  const r = await rpc<{ status: string } | null>(chain, 'eth_getTransactionReceipt', [hash]);
  if (!r) return 'pending';
  return r.status === '0x1' ? 'confirmed' : 'failed';
}

export async function nativeBalance(chain: string, address: string): Promise<bigint> {
  return BigInt(await rpc<string>(chain, 'eth_getBalance', [address, 'latest']));
}
export async function tokenBalance(chain: string, contract: string, address: string): Promise<bigint> {
  const data = '0x70a08231' + address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const r = await rpc<string>(chain, 'eth_call', [{ to: contract, data }, 'latest']);
  return r && r.length > 2 ? BigInt(r) : 0n;
}
export const EVM_EXPLORER: Record<string, string> = {
  ethereum: 'https://etherscan.io/tx/', base: 'https://basescan.org/tx/', arbitrum: 'https://arbiscan.io/tx/', optimism: 'https://optimistic.etherscan.io/tx/',
  polygon: 'https://polygonscan.com/tx/', bsc: 'https://bscscan.com/tx/', avalanche: 'https://snowtrace.io/tx/',
};
