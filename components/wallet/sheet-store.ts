import { create } from 'zustand';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';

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
