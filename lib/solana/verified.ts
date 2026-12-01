import { WSOL_MINT, USDC_MINT, USDT_MINT } from './constants';

/** Genuine mints of well-known Solana assets. Any other token using one of these symbols or names is an impersonator. */
export interface CoreToken { mint: string; symbol: string; name: string }
export const CORE_TOKENS: CoreToken[] = [
  { mint: WSOL_MINT, symbol: 'SOL', name: 'Solana' },
  { mint: USDC_MINT, symbol: 'USDC', name: 'USD Coin' },
  { mint: USDT_MINT, symbol: 'USDT', name: 'Tether USD' },
  { mint: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', symbol: 'PYUSD', name: 'PayPal USD' },
  { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter' },
  { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk' },
  { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', symbol: 'WIF', name: 'dogwifhat' },
  { mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3', symbol: 'PYTH', name: 'Pyth Network' },
  { mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL', symbol: 'JTO', name: 'Jito' },
  { mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', symbol: 'RAY', name: 'Raydium' },
  { mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', symbol: 'MSOL', name: 'Marinade staked SOL' },
  { mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', symbol: 'JITOSOL', name: 'Jito Staked SOL' },
  { mint: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', symbol: 'WBTC', name: 'Wrapped BTC (Portal)' },
  { mint: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', symbol: 'WETH', name: 'Wrapped ETH (Portal)' },
];
/** Wrapped copies of coins that live on other blockchains. Zyva does not offer them: real BTC and ETH are swapped with Cross-chain. */
export const WRAPPED_MINTS = new Set(['3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs']);
/** Any wrapped / bridged copy of another coin (not plain SOL). Zyva does not offer these. */
export function isWrapped(x: { mint?: string; address?: string; name?: string; symbol?: string }): boolean {
  const mint = x.mint ?? x.address ?? '';
  if (mint === 'So11111111111111111111111111111111111111112') return false;
  if (WRAPPED_MINTS.has(mint)) return true;
  return /\b(wrapped|bridged)\b/i.test(x.name ?? '') || /^(w|st|wst)(btc|eth|bnb|avax|matic|ltc|doge|xrp|trx)$/i.test(x.symbol ?? '');
}
export const CORE_MINTS = new Set(CORE_TOKENS.map((c) => c.mint));
const CORE_SYMS = new Set(CORE_TOKENS.map((c) => c.symbol));
const CORE_NAMES = new Set(CORE_TOKENS.map((c) => norm(c.name)).concat(['TETHER', 'USDCOIN', 'WRAPPEDSOL']));

export function norm(x: string): string {
  return String(x ?? '').normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, '').replace(/^(erc20|trc20|bep20)[-_]?/i, '').toUpperCase();
}
/** True when a non-genuine token copies a core asset's symbol or name. */
export function isImpersonator(t: { mint: string; symbol?: string; name?: string }): boolean {
  if (CORE_MINTS.has(t.mint)) return false;
  return CORE_SYMS.has(norm(t.symbol ?? '')) || CORE_NAMES.has(norm(t.name ?? '')) || /tether/i.test(t.name ?? '');
}
