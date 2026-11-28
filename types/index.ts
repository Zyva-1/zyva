export type Side = 'buy' | 'sell';

export type OrderStatus =
  | 'quoted'
  | 'submitted'
  | 'confirmed'
  | 'finalized'
  | 'rejected'
  | 'failed'
  | 'expired';

export type PrivacyMode = 'public' | 'followers' | 'private';

export interface FeeTier {
  tier: string;
  /** inclusive lower bound, USD decimal string */
  minUsd: string;
  /** exclusive upper bound, USD decimal string, null = unbounded */
  maxUsd: string | null;
  rateBps: number;
}

export interface FeeSchedule {
  version: number;
  effectiveFrom: string; // ISO
  tiers: FeeTier[];
}

export interface FeeQuote {
  scheduleVersion: number;
  tier: string;
  rateBps: number;
  /** fee in base units of feeAsset */
  feeAmount: bigint;
  feeAsset: string;
  /** fee in micro-USD (1e-6) */
  feeUsdMicro: bigint;
  notionalUsdMicro: bigint;
}

export interface Fill {
  side: Side;
  mint: string;
  /** token quantity as decimal-adjusted number string */
  qty: string;
  /** execution price in USD per token, decimal string */
  priceUsd: string;
  feeUsd: string;
  gasUsd: string;
  blockTime: string;
  externalBasis?: boolean;
}

export class ZyvaError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = 'ZyvaError';
  }
}
