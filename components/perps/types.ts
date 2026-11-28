export interface Market { coin: string; asset: number; szDecimals: number; maxLeverage: number; assetMaxLeverage: number; markPx: number; midPx: number; change24h: number; fundingHourly: number; openInterestUsd: number; dayVolumeUsd: number }
export interface Position { coin: string; side: 'long' | 'short'; size: number; entryPx: number; markPx: number; notional: number; margin: number; pnl: number; roe: number; liquidationPx: number | null; leverage: number; marginMode: 'cross' | 'isolated'; funding: number; distanceToLiq: number | null }
export interface OpenOrder { coin: string; oid: number; side: 'buy' | 'sell'; size: number; price: number; at: number }
export interface Account {
  enabled: boolean; builderFeeBps: number; maxLeverage: number; address: string | null; stage: 'off' | 'deposit' | 'enable' | 'ready';
  accountValue: number; withdrawable: number; marginUsed: number; unrealizedPnl: number; walletUsdc: number; walletGasEth: number; minDeposit: number;
  positions: Position[]; orders: OpenOrder[]; bridge: string; missing?: string[];
}
export interface Quote { coin: string; leverage: number; price: number; size: number; notional: number; margin: number; liquidationPx: number | null; fees: { hl: number; zyva: number; total: number }; maxLeverage: number }
export const pct = (x: number, d = 2) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(d)}%`;
