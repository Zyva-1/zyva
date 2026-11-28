export const WSOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDT_MINT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB';
export const JUPITER_PROGRAM = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
export const COMPUTE_BUDGET_PROGRAM = 'ComputeBudget111111111111111111111111111111';
export const SYSTEM_PROGRAM = '11111111111111111111111111111111';
export const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022_PROGRAM = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const ATA_PROGRAM = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';

export type QuoteAsset = 'SOL' | 'USDC';
export const QUOTE_ASSETS: Record<QuoteAsset, { mint: string; decimals: number }> = {
  SOL: { mint: WSOL_MINT, decimals: 9 },
  USDC: { mint: USDC_MINT, decimals: 6 },
};

/** Deposit assets supported on Solana at MVP. */
export const DEPOSIT_ASSETS = {
  SOL: { mint: WSOL_MINT, decimals: 9 },
  USDC: { mint: USDC_MINT, decimals: 6 },
  USDT: { mint: USDT_MINT, decimals: 6 },
} as const;

export const MIN_NETWORK_FEE_LAMPORTS = 5_000n;
export const ATA_RENT_LAMPORTS = 2_039_280n;
export const QUOTE_TTL_MS = 10_000;

/** Pump.fun bonding-curve program (allowed only for trades routed to the curve). */
export const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
