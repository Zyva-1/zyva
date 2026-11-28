'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtCompact, fmtPct, fmtPrice, pnlClass } from '@/lib/client/format';
import { Empty, ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';

export default function Watchlist() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ['watchlist'], queryFn: () => api<{ items: any[]; max: number }>('/watchlist'), refetchInterval: 5_000 });
  const trend = useQuery({ queryKey: ['trending'], queryFn: () => api<{ tokens: any[] }>('/trending'), staleTime: 30_000, retry: false });
  const del = useMutation({ mutationFn: (mint: string) => api(`/watchlist?mint=${mint}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['watchlist'] }) });
  const have = new Set((data?.items ?? []).map((t) => t.mint));
  const suggest = (trend.data?.tokens ?? []).filter((t) => !have.has(t.mint)).slice(0, 6);
  const grid = 'lg:grid lg:grid-cols-[minmax(180px,1.6fr)_repeat(5,minmax(90px,1fr))_96px] lg:gap-3';
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between"><div><h1 className="text-2xl font-bold">Watchlist</h1><p className="text-sm text-muted">Tokens you are keeping an eye on</p></div><span className="text-xs text-muted">{data?.items.length ?? 0} / {data?.max ?? 200}</span></div>
      <ErrorNote error={error} />
      {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}
      {data && data.items.length === 0 && <Empty title="Nothing on your watchlist" hint="Tap ☆ Watch on any token page." href="/trending" cta="Find tokens" />}
      {data && data.items.length > 0 && (
        <div className="card overflow-hidden">
          <div className={`hidden border-b border-white/[.07] px-5 py-3 text-xs font-semibold text-muted ${grid}`}><span>Token</span><span>Price</span><span>1h</span><span>24h</span><span>Market cap</span><span>Volume</span><span /></div>
          <ul className="divide-y divide-white/[.05]">
            {data.items.map((t) => (
              <li key={t.mint} className={`flex items-center gap-3 px-4 py-3 hover:bg-white/[.04] lg:px-5 ${grid}`}>
                <Link href={`/trade/${t.mint}`} className="flex min-w-0 flex-1 items-center gap-3 lg:flex-none">
                  <TokenAvatar src={t.logo_url} symbol={t.symbol} size={36} />
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{t.symbol}</span><span className="num block text-xs text-muted lg:hidden">MC {fmtCompact(t.marketCap)} · Vol {fmtCompact(t.volume24h)}</span></span>
                  <span className="text-right lg:hidden"><span className="num block font-semibold">{fmtPrice(t.priceUsd)}</span><span className={`num block text-xs ${pnlClass(t.change24h)}`}>{fmtPct(t.change24h)}</span></span>
                </Link>
                <span className="num hidden text-sm font-semibold lg:block">{fmtPrice(t.priceUsd)}</span>
                <span className={`num hidden text-sm font-semibold lg:block ${pnlClass(t.change1h)}`}>{fmtPct(t.change1h)}</span>
                <span className={`num hidden text-sm font-semibold lg:block ${pnlClass(t.change24h)}`}>{fmtPct(t.change24h)}</span>
                <span className="num hidden text-sm lg:block">{fmtCompact(t.marketCap)}</span>
                <span className="num hidden text-sm lg:block">{fmtCompact(t.volume24h)}</span>
                <span className="flex items-center justify-end gap-2">
                  <button onClick={() => useSwapSheet.getState().open(t.mint, 'buy')} className="hidden rounded-full bg-up/15 px-4 py-1.5 text-xs font-bold text-up hover:bg-up/25 lg:block">Buy</button>
                  <button className="btn-ghost !px-2.5 !py-1.5 text-xs" onClick={() => del.mutate(t.mint)} aria-label={`Remove ${t.symbol}`}>✕</button></span>
              </li>))}
          </ul>
        </div>)}
      {suggest.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">Trending, worth a look</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {suggest.map((t) => (
              <Link key={t.mint} href={`/trade/${t.mint}`} className="card flex items-center gap-3 p-3 hover:border-brand/50">
                <TokenAvatar src={t.imageUrl} symbol={t.symbol} size={40} />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{t.symbol}</span><span className="block truncate text-xs text-muted">{t.name}</span></span>
                <span className="text-right"><span className="num block text-sm font-semibold">{fmtPrice(t.priceUsd)}</span><span className={`num block text-xs ${pnlClass(t.change24h)}`}>{fmtPct(t.change24h)}</span></span>
              </Link>))}
          </div>
        </section>)}
    </div>
  );
}
