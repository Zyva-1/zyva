'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtCompact, fmtPct, fmtPrice, pnlClass } from '@/lib/client/format';
import { ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';

const W = ['5m', '1h', '6h', '24h'] as const;
const SORTS = [['rank', '#'], ['price', 'Price'], ['change', '24h'], ['vol', 'Volume'], ['liq', 'Liquidity']] as const;

export default function Trending() {
  const [w, setW] = useState<(typeof W)[number]>('1h');
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>('rank');
  const { data, isLoading, error } = useQuery({ queryKey: ['trending', w], queryFn: () => api<{ tokens: any[] }>(`/trending?window=${w}`), refetchInterval: 30_000 });
  const smart = useQuery({ queryKey: ['smart-money'], queryFn: () => api<{ items: any[] }>('/smart-money'), refetchInterval: 30_000, retry: false });
  const n = (v: any) => Number(v) || 0;
  const rows = useMemo(() => {
    const t = (data?.tokens ?? []).map((x, i) => ({ ...x, rank: i + 1 }));
    const key: Record<string, (x: any) => number> = { price: (x) => -n(x.priceUsd), change: (x) => -n(x.change24h), vol: (x) => -n(x.volume24h), liq: (x) => -n(x.liquidityUsd), rank: (x) => x.rank };
    return t.sort((a, b) => key[sort](a) - key[sort](b));
  }, [data, sort]);
  const hot = useMemo(() => [...(data?.tokens ?? [])].sort((a, b) => n(b.change24h) - n(a.change24h)).slice(0, 4), [data]);
  const totalVol = (data?.tokens ?? []).reduce((s, x) => s + n(x.volume24h), 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Trending</h1><p className="text-sm text-muted">Most active Solana tokens right now{totalVol > 0 && <> · {fmtCompact(totalVol)} 24h volume</>}</p></div>
        <div className="flex gap-1 rounded-full bg-white/[.06] p-1">{W.map((x) => <button key={x} onClick={() => setW(x)} className={`rounded-full px-4 py-1.5 text-xs font-semibold ${w === x ? 'bg-brand text-bg' : 'text-muted hover:text-white'}`}>{x}</button>)}</div></div>
      <ErrorNote error={error} />
      {smart.data && smart.data.items.length > 0 && (
        <section aria-label="Smart money">
          <div className="mb-2 flex items-baseline justify-between"><h2 className="font-semibold">Smart money is buying</h2><span className="text-xs text-muted">Last 6 hours</span></div>
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
            {smart.data.items.slice(0, 8).map((t) => (
              <Link key={t.mint} href={`/trade/${t.mint}`} className="card min-w-[220px] shrink-0 p-4 transition hover:border-brand/50 sm:min-w-0">
                <div className="flex items-center gap-3"><TokenAvatar src={t.logo} symbol={t.symbol || '?'} size={36} />
                  <div className="min-w-0 flex-1"><p className="font-bold">{t.symbol || 'Token'}</p><p className="truncate text-xs text-muted">{t.who?.length ? t.who.join(', ') : 'Trusted wallets'}</p></div></div>
                <p className="mt-3 text-sm"><b>{t.wallets}</b> wallets bought <b className="num">${t.usd.toLocaleString('en')}</b></p>
              </Link>))}
          </div>
          <p className="mt-1 text-[11px] text-muted">Wallets with a good track record. Information only, not advice: they can be wrong.</p>
        </section>)}
      {hot.length > 0 && (
        <div className="hidden gap-3 lg:grid lg:grid-cols-4">
          {hot.map((t, i) => (
            <Link key={t.pool} href={`/trade/${t.mint}`} className="card p-4 transition hover:border-brand/50">
              <div className="flex items-center gap-3"><TokenAvatar src={t.imageUrl} symbol={t.symbol} size={40} />
                <div className="min-w-0 flex-1"><p className="font-bold">{t.symbol}</p><p className="truncate text-xs text-muted">{t.name}</p></div>
                <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] font-bold text-brand">{i === 0 ? 'TOP GAINER' : `#${i + 1}`}</span></div>
              <p className="num mt-3 text-xl font-bold">{fmtPrice(t.priceUsd)}</p>
              <p className="mt-0.5 flex justify-between text-xs"><span className={`num font-semibold ${pnlClass(t.change24h)}`}>{fmtPct(t.change24h)}</span><span className="num text-muted">Vol {fmtCompact(t.volume24h)}</span></p>
            </Link>))}
        </div>)}
      {isLoading && [0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}
      <div className="card overflow-hidden">
        <div className="hidden grid-cols-[48px_minmax(180px,1.6fr)_repeat(4,minmax(90px,1fr))_96px] items-center gap-3 border-b border-white/[.07] px-5 py-3 text-xs font-semibold text-muted lg:grid">
          <button onClick={() => setSort('rank')} className={`text-left hover:text-white ${sort === 'rank' ? 'text-white' : ''}`}>#</button><span>Token</span>
          {SORTS.slice(1).map(([k, l]) => <button key={k} onClick={() => setSort(k)} className={`text-left hover:text-white ${sort === k ? 'text-white' : ''}`}>{l}{sort === k && ' ↓'}</button>)}
          <span />
        </div>
        <ul className="divide-y divide-white/[.05]">
          {rows.map((t) => (
            <li key={t.pool}>
              <Link href={`/trade/${t.mint}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[.04] lg:grid lg:grid-cols-[48px_minmax(180px,1.6fr)_repeat(4,minmax(90px,1fr))_96px] lg:px-5">
                <span className="num w-6 text-sm text-muted lg:w-auto">{t.rank}</span>
                <span className="flex min-w-0 flex-1 items-center gap-3 lg:flex-none"><TokenAvatar src={t.imageUrl} symbol={t.symbol} size={36} /><span className="min-w-0"><span className="block font-semibold">{t.symbol}</span><span className="block truncate text-xs text-muted">{t.name}</span></span></span>
                <span className="hidden text-right text-xs text-muted sm:block lg:hidden"><span className="block">Vol {fmtCompact(t.volume24h)}</span><span className="block">Liq {fmtCompact(t.liquidityUsd)}</span></span>
                <span className="num hidden text-sm font-semibold lg:block">{fmtPrice(t.priceUsd)}</span>
                <span className={`num hidden text-sm font-semibold lg:block ${pnlClass(t.change24h)}`}>{fmtPct(t.change24h)}</span>
                <span className="num hidden text-sm lg:block">{fmtCompact(t.volume24h)}</span>
                <span className="num hidden text-sm lg:block">{fmtCompact(t.liquidityUsd)}</span>
                <span className="w-28 text-right lg:hidden"><span className="num block font-semibold">{fmtPrice(t.priceUsd)}</span><span className={`num block text-xs ${pnlClass(t.change24h)}`}>{fmtPct(t.change24h)}</span></span>
                <span className="hidden justify-end lg:flex"><button onClick={(e) => { e.preventDefault(); useSwapSheet.getState().open(t.mint, 'buy'); }} className="rounded-full bg-up/15 px-4 py-1.5 text-xs font-bold text-up hover:bg-up/25">Buy</button></span>
              </Link>
            </li>))}
        </ul>
      </div>
      <p className="text-[11px] text-muted">Trending is ranked by market activity from public data. It is not a recommendation.</p>
    </div>
  );
}
