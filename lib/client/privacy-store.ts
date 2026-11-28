import { create } from 'zustand';

const KEY = 'zyva.hideBalances';
const read = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

export const useHideBalances = create<{ hidden: boolean; hydrate: () => void; toggle: () => void }>((set, get) => ({
  hidden: false,
  hydrate: () => set({ hidden: read() }),
  toggle: () => { const h = !get().hidden; try { localStorage.setItem(KEY, h ? '1' : '0'); } catch { /* storage unavailable */ } set({ hidden: h }); },
}));
