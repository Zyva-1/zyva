/** Coins and networks shown in the Deposit picker. Used by the UI and the deposit-address API. */
export const CHAINS: Record<string, { label: string; kind: 'solana' | 'evm' | 'other' }> = {
  solana: { label: 'Solana', kind: 'solana' },
  ethereum: { label: 'Ethereum', kind: 'evm' }, base: { label: 'Base', kind: 'evm' }, arbitrum: { label: 'Arbitrum One', kind: 'evm' },
  optimism: { label: 'Optimism', kind: 'evm' }, polygon: { label: 'Polygon', kind: 'evm' }, bsc: { label: 'BNB Smart Chain', kind: 'evm' }, avalanche: { label: 'Avalanche C-Chain', kind: 'evm' },
  bitcoin: { label: 'Bitcoin', kind: 'other' }, tron: { label: 'Tron (TRC20)', kind: 'other' }, xrp: { label: 'XRP Ledger', kind: 'other' },
  sui: { label: 'Sui', kind: 'other' }, aptos: { label: 'Aptos', kind: 'other' },
  cardano: { label: 'Cardano', kind: 'other' }, dogecoin: { label: 'Dogecoin', kind: 'other' }, litecoin: { label: 'Litecoin', kind: 'other' }, ton: { label: 'TON', kind: 'other' },
};

/**
 * Chains Privy can create a wallet for beyond Solana and Ethereum, keyed by Privy's chain type.
 * Each user gets one address per chain. Doge, Litecoin and Cardano are not offered by Privy, so they stay "coming soon".
 */
export const PRIVY_EXTENDED: Record<string, string> = {
  'bitcoin-segwit': 'bitcoin', tron: 'tron', ton: 'ton', sui: 'sui', aptos: 'aptos', xrpl: 'xrp',
};

export interface Coin { symbol: string; name: string; networks: string[]; /** CoinGecko id, for coins found through the full catalog search */ cg?: string; logo?: string | null }
export const COINS: Coin[] = [
  { symbol: 'BTC', name: 'Bitcoin', networks: ['bitcoin'] },
  { symbol: 'ETH', name: 'Ethereum', networks: ['ethereum', 'base', 'arbitrum', 'optimism'] },
  { symbol: 'SOL', name: 'Solana', networks: ['solana'] },
  { symbol: 'USDC', name: 'USD Coin', networks: ['solana', 'ethereum', 'base', 'arbitrum', 'polygon', 'bsc', 'avalanche', 'optimism', 'sui', 'aptos'] },
  { symbol: 'USDT', name: 'Tether', networks: ['solana', 'ethereum', 'tron', 'bsc', 'polygon', 'arbitrum', 'optimism', 'avalanche', 'ton', 'aptos'] },
  { symbol: 'BNB', name: 'BNB', networks: ['bsc'] },
  { symbol: 'XRP', name: 'XRP', networks: ['xrp'] },
  { symbol: 'ADA', name: 'Cardano', networks: ['cardano'] },
  { symbol: 'DOGE', name: 'Dogecoin', networks: ['dogecoin'] },
  { symbol: 'TRX', name: 'Tron', networks: ['tron'] },
  { symbol: 'AVAX', name: 'Avalanche', networks: ['avalanche'] },
  { symbol: 'LTC', name: 'Litecoin', networks: ['litecoin'] },
  { symbol: 'POL', name: 'Polygon', networks: ['polygon'] },
  { symbol: 'TON', name: 'Toncoin', networks: ['ton'] },
  { symbol: 'SUI', name: 'Sui', networks: ['sui'] },
  { symbol: 'APT', name: 'Aptos', networks: ['aptos'] },
  { symbol: 'LINK', name: 'Chainlink', networks: ['ethereum', 'bsc'] },
  { symbol: 'DAI', name: 'Dai', networks: ['ethereum', 'base', 'arbitrum'] },
  { symbol: 'SHIB', name: 'Shiba Inu', networks: ['ethereum'] },
  { symbol: 'JUP', name: 'Jupiter', networks: ['solana'] },
  { symbol: 'BONK', name: 'Bonk', networks: ['solana'] },
  { symbol: 'WIF', name: 'dogwifhat', networks: ['solana'] },
  { symbol: 'JTO', name: 'Jito', networks: ['solana'] },
  { symbol: 'RAY', name: 'Raydium', networks: ['solana'] },
  { symbol: 'PYTH', name: 'Pyth Network', networks: ['solana'] },
];
export const isMint = (s: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
