'use client';
import { create } from 'zustand';

export interface Toast { id: number; title: string; body?: string; tone?: 'default' | 'up' | 'down'; href?: string; action?: { label: string; href: string } }
interface S { toasts: Toast[]; burst: number; push: (t: Omit<Toast, 'id'>) => void; dismiss: (id: number) => void; celebrate: () => void }
let n = 0;
export const useToasts = create<S>((set, get) => ({
  toasts: [], burst: 0,
  push: (t) => {
    const id = ++n;
    set({ toasts: [...get().toasts.slice(-3), { ...t, id }] });
    setTimeout(() => get().dismiss(id), 7000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
  celebrate: () => set({ burst: get().burst + 1 }),
}));
