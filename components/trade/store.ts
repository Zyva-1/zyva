import { create } from 'zustand';

export type TradeSide = 'buy' | 'sell';
interface TradeState {
  side: TradeSide;
  quoteAsset: 'SOL' | 'USDC';
  amount: string;      // buy: quote asset amount; sell: token amount (when percent is null)
  percent: number | null;
  slippageBps: number;
  set: (p: Partial<Omit<TradeState, 'set'>>) => void;
}

const loadSlip = () => { try { return Number(localStorage.getItem('zyva_slip')) || 100; } catch { return 100; } };

export const useTrade = create<TradeState>((set) => ({
  side: 'buy', quoteAsset: 'SOL', amount: '', percent: null,
  slippageBps: typeof window === 'undefined' ? 100 : loadSlip(),
  set: (p) => {
    if (p.slippageBps) { try { localStorage.setItem('zyva_slip', String(p.slippageBps)); } catch { /* ignore */ } }
    set(p);
  },
}));
