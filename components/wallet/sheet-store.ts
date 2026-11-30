import { create } from 'zustand';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';
import { DEPOSIT_ASSETS } from '@/lib/solana/constants';

/** The coin a wallet sheet was opened for (clicking a coin in "My balance"). Without one, the sheet shows the coin picker. */
export interface SheetCoin { symbol: string; name: string; logo?: string | null }

/** Which wallet sheet is open (Deposit / Withdraw). Open it from anywhere: useSheet.getState().open('deposit') or open('deposit', { symbol: 'BTC', name: 'Bitcoin' }). Only one pop-up is ever open: opening this closes the swap pop-up. */
interface S { kind: 'deposit' | 'withdraw' | 'swap' | 'sell' | null; coin: SheetCoin | null; open: (k: 'deposit' | 'withdraw' | 'swap' | 'sell', coin?: SheetCoin | null) => void; close: () => void }
export const useSheet = create<S>((set) => ({
  kind: null,
  coin: null,
  open: (kind, coin = null) => { useSwapSheet.getState().close(); set({ kind, coin }); },
  close: () => set({ kind: null, coin: null }),
}));

/** The mint a coin is swapped by on Solana (SOL, USDC, USDT or any Solana token); null for coins on other blockchains (BTC, ETH, ...). */
export const swapMintOf = (symbol?: string): string | null =>
  !symbol ? null : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(symbol) ? symbol : (DEPOSIT_ASSETS as Record<string, { mint: string }>)[symbol]?.mint ?? null;

/** Tapping a coin you hold: Solana coins open on Swap, coins on other blockchains open on Cross-chain. Deposit and Withdraw are always one tap away. */
export const openCoin = (coin: SheetCoin) => useSheet.getState().open(swapMintOf(coin.symbol) ? 'sell' : 'swap', coin);
