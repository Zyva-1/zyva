'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { WSOL_MINT, USDC_MINT, USDT_MINT } from '@/lib/solana/constants';

const CASH_MINTS = new Set([WSOL_MINT, USDC_MINT, USDT_MINT]);
import { useMultichain } from '@/components/home/use-multichain';

export interface Asset {
  key: string; symbol: string; name: string; logo?: string | null; amountText: string; usd: number; ch: number | null;
  /** the coin's trading page (price, chart), when it has one */
  mint?: string;
  /** what the Deposit / Withdraw sheets call this asset */
  sheet: { symbol: string; name: string; logo?: string | null };
  kind: 'cash' | 'coin' | 'token';
}

const amt = (v: number | string) => String(Number(Number(v).toPrecision(6)));

/** Everything the user holds, biggest value first. Shared by the Home preview and the full Assets page (same queries, so no extra requests). */
export function useAssets() {
  const pf = useQuery({ queryKey: ['portfolio'], queryFn: () => api<any>('/portfolio'), refetchInterval: 15_000 });
  const mc = useMultichain();
  const majors = useQuery({ queryKey: ['majors'], queryFn: () => api<{ tokens: any[] }>('/markets/majors'), staleTime: 30_000, retry: false });
  const bySym = (sym: string) => (majors.data?.tokens ?? []).find((x: any) => x.symbol === sym);

  const cash = (pf.data?.balances ?? []).filter((b: any) => Number(b.amount) > 0);
  // closed positions (qty 0, kept server-side for realized P&L) are not assets; SOL/USDC/USDT already show as cash balances
  const positions = (pf.data?.positions ?? []).filter((p: any) => Number(p.qty) > 1e-9 && !CASH_MINTS.has(p.mint) && !cash.some((b: any) => b.asset === p.symbol));
  const otherCoins = Object.values((mc.data?.holdings ?? []).filter((h: any) => h.amount > 0 && !cash.some((b: any) => b.asset === h.symbol))
    .reduce((acc: Record<string, { symbol: string; name: string; amount: number; usd: number }>, h: any) => {
      const r = acc[h.symbol] ?? (acc[h.symbol] = { symbol: h.symbol, name: h.name, amount: 0, usd: 0 }); r.amount += h.amount; r.usd += h.usd; return acc;
    }, {})) as { symbol: string; name: string; amount: number; usd: number }[];

  const assets: Asset[] = [
    ...cash.map((b: any): Asset => { const mk = bySym(b.asset); return { key: `c-${b.asset}`, symbol: b.asset, name: mk?.name ?? b.asset, logo: mk?.imageUrl, amountText: `${amt(b.amount)} ${b.asset}`, usd: Number(b.usd), ch: mk ? Number(mk.change24h) : null, mint: mk?.mint, sheet: { symbol: b.asset, name: b.asset, logo: mk?.imageUrl }, kind: 'cash' }; }),
    ...otherCoins.map((c): Asset => { const mk = bySym(c.symbol); return { key: `o-${c.symbol}`, symbol: c.symbol, name: c.name, logo: mk?.imageUrl, amountText: `${amt(c.amount)} ${c.symbol}`, usd: c.usd, ch: mk ? Number(mk.change24h) : null, mint: mk?.mint, sheet: { symbol: c.symbol, name: c.name, logo: mk?.imageUrl }, kind: 'coin' }; }),
    ...positions.map((p: any): Asset => { const cost = Number(p.avgCostUsd) * Number(p.qty); return { key: `p-${p.mint}`, symbol: p.symbol, name: p.name ?? p.symbol, logo: p.logo, amountText: `${amt(p.qty)} ${p.symbol}`, usd: Number(p.valueUsd), ch: cost > 0 ? (Number(p.unrealizedPnlUsd) / cost) * 100 : null, mint: p.mint, sheet: { symbol: p.mint, name: p.name ?? p.symbol, logo: p.logo }, kind: 'token' }; }),
  ].sort((a, b) => b.usd - a.usd);

  return { assets, isLoading: pf.isLoading, error: pf.error, totalUsd: assets.reduce((t, a) => t + a.usd, 0) };
}
