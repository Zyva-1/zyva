import { getAddress } from 'viem';
import { query } from '@/lib/db';
import { memo } from '@/lib/mcache';
import { EVM } from '@/lib/chains/balances';
import { EVM_ADDRESS, EVM_TRADE_CHAINS, getEvmPair, isEvmTradeChain, type EvmTradeChain, type EvmPairInfo } from '@/lib/market-data/dexscreener';
import { isWrapped } from '@/lib/solana/verified';
import { ZyvaError } from '@/types';

/** Buying needs at least this much money in the coin's pool, so people can sell again. */
export const MIN_BUY_LIQUIDITY_USD = 10_000;
/** Taxes above this on a buy or sell make a coin unfair to trade. */
export const MAX_TAX = 0.25;

export const CHAIN_NAME: Record<EvmTradeChain, string> = { base: 'Base', ethereum: 'Ethereum', bsc: 'BNB Chain' };
const GOPLUS_ID: Record<EvmTradeChain, number> = { ethereum: 1, base: 8453, bsc: 56 };

/** Networks an admin has switched on for buying coins (chains.enabled_spot). Answered from memory for 5 seconds. */
export async function enabledTradeChains(): Promise<EvmTradeChain[]> {
  const rows = await memo('evm:enabled', 5000, () => query<{ id: string }>(`SELECT id FROM chains WHERE enabled_spot = TRUE AND id = ANY($1)`, [[...EVM_TRADE_CHAINS]]));
  return rows.map((r) => r.id).filter(isEvmTradeChain);
}
export async function assertTradeChainOn(chain: string): Promise<EvmTradeChain> {
  if (!isEvmTradeChain(chain) || !(await enabledTradeChains()).includes(chain))
    throw new ZyvaError('FEATURE_DISABLED', 'Trading coins on this network is not open yet.', 403);
  return chain;
}

async function rpc<T>(chain: string, method: string, params: unknown[]): Promise<T> {
  const r = await fetch(EVM[chain].rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(8000) });
  const j = (await r.json()) as { result?: T; error?: { message: string } };
  if (j.error) throw new Error(j.error.message);
  return j.result as T;
}
const pad = (a: string) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');

/** What the contract itself says: decimals and symbol are read from the chain, never taken from the browser. */
export async function erc20Meta(chain: string, address: string): Promise<{ decimals: number; symbol: string }> {
  if (!EVM[chain] || !EVM_ADDRESS.test(address)) throw new ZyvaError('INVALID_ADDRESS', 'That is not a valid coin address.', 422);
  return memo(`erc20:${chain}:${address.toLowerCase()}`, 3_600_000, async () => {
    let decimals: number;
    try { decimals = Number(BigInt(await rpc<string>(chain, 'eth_call', [{ to: address, data: '0x313ce567' }, 'latest']))); }
    catch { throw new ZyvaError('TOKEN_NOT_FOUND', 'That address is not a coin on this network.', 404); }
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) throw new ZyvaError('TOKEN_NOT_FOUND', 'That address is not a coin on this network.', 404);
    let symbol = '';
    try {
      const hex = (await rpc<string>(chain, 'eth_call', [{ to: address, data: '0x95d89b41' }, 'latest'])).slice(2);
      const bytes = Buffer.from(hex, 'hex');
      // normal coins return a text string (offset, length, bytes); a few old ones return 32 raw bytes
      symbol = bytes.length >= 96 ? bytes.subarray(64, 64 + Number(BigInt('0x' + hex.slice(64, 128)))).toString('utf8') : bytes.subarray(0, 32).toString('utf8');
    } catch { /* fall back below */ }
    symbol = symbol.replace(/[^A-Za-z0-9$._-]/g, '').slice(0, 12) || `${address.slice(0, 6)}…`;
    return { decimals, symbol };
  });
}

export async function erc20Balance(chain: string, token: string, owner: string): Promise<bigint> {
  return BigInt(await rpc<string>(chain, 'eth_call', [{ to: token, data: '0x70a08231' + pad(owner) }, 'latest']));
}
export async function nativeBalance(chain: string, owner: string): Promise<bigint> {
  return BigInt(await rpc<string>(chain, 'eth_getBalance', [owner, 'latest']));
}

export interface Security { checked: boolean; honeypot: boolean; cannotSell: boolean; buyTax: number | null; sellTax: number | null; notes: string[] }

/** Free scam check (GoPlus). If the service cannot be reached we say "not checked" and carry on: LI.FI also refuses routes it cannot simulate. */
export async function securityCheck(chain: EvmTradeChain, address: string): Promise<Security> {
  return memo(`sec:${chain}:${address.toLowerCase()}`, 300_000, async () => {
    const none: Security = { checked: false, honeypot: false, cannotSell: false, buyTax: null, sellTax: null, notes: [] };
    try {
      const r = await fetch(`https://api.gopluslabs.io/api/v1/token_security/${GOPLUS_ID[chain]}?contract_addresses=${address.toLowerCase()}`, { signal: AbortSignal.timeout(4000) });
      if (!r.ok) return none;
      const t = ((await r.json()) as any)?.result?.[address.toLowerCase()];
      if (!t) return none;
      const num = (v: unknown) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
      const notes: string[] = [];
      const honeypot = t.is_honeypot === '1';
      const cannotSell = t.cannot_sell_all === '1';
      if (t.is_mintable === '1') notes.push('The creator can make more of this coin at any time.');
      if (t.owner_change_balance === '1') notes.push('The creator can change people\'s balances.');
      if (t.is_blacklisted === '1') notes.push('The creator can block wallets from selling.');
      if (t.hidden_owner === '1') notes.push('The real owner of this coin is hidden.');
      if (t.can_take_back_ownership === '1') notes.push('The creator can take back control of the coin.');
      return { checked: true, honeypot, cannotSell, buyTax: num(t.buy_tax), sellTax: num(t.sell_tax), notes };
    } catch { return none; }
  });
}

/** Plain-language reasons a coin must not be bought. Selling is never blocked. */
export function buyBlocker(pair: EvmPairInfo | null, sec: Security): string | null {
  if (!pair) return 'We could not find this coin\'s market, so it cannot be bought right now.';
  if (isWrapped({ address: pair.mint, name: pair.name, symbol: pair.symbol })) return 'Zyva does not offer wrapped or bridged coins. To get real BTC or ETH use Cross-chain in your wallet.';
  if (pair.liquidityUsd < MIN_BUY_LIQUIDITY_USD) return `This coin has very little money behind it ($${Math.round(pair.liquidityUsd).toLocaleString('en')}). Zyva only lets you buy coins with at least $${MIN_BUY_LIQUIDITY_USD.toLocaleString('en')} in their pool, so you can sell again later.`;
  if (sec.honeypot || sec.cannotSell) return 'This coin looks like a trap: people can buy it but not sell it. Zyva will not let you buy it.';
  if ((sec.buyTax ?? 0) > MAX_TAX || (sec.sellTax ?? 0) > MAX_TAX) return `This coin takes a very large cut on every trade (${Math.round(Math.max(sec.buyTax ?? 0, sec.sellTax ?? 0) * 100)}%). Zyva will not let you buy it.`;
  return null;
}

export async function evmPairOrThrow(chain: EvmTradeChain, address: string): Promise<EvmPairInfo | null> {
  return getEvmPair(chain, getAddress(address)).catch(() => null);
}
