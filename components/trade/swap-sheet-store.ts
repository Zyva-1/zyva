import { create } from 'zustand';
import { useTrade } from '@/components/trade/store';
import { useDash } from '@/components/home/dash-store';

/** Opens the Buy/Sell pop-up for a token from anywhere: useSwapSheet.getState().open(mint, 'buy'). */
interface S { mint: string | null; open: (mint: string, side?: 'buy' | 'sell') => void; close: () => void }
export const useSwapSheet = create<S>((set) => ({
  mint: null,
  open: (mint, side = 'buy') => {
    useTrade.getState().set({ side, amount: '', percent: null });
    // On the large-screen dashboard the token loads in place (chart + Fast action) instead of a pop-up.
    if (useDash.getState().active) { useDash.getState().pick(mint); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    set({ mint });
  },
  close: () => set({ mint: null }),
}));
