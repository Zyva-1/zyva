import { create } from 'zustand';

/** Large-screen Home: which token the Statistics chart + Fast action show. `active` is true while the dashboard is mounted. */
interface D { active: boolean; mint: string | null; setActive: (a: boolean) => void; pick: (m: string | null) => void }
export const useDash = create<D>((set) => ({ active: false, mint: null, setActive: (active) => set({ active }), pick: (mint) => set({ mint }) }));
