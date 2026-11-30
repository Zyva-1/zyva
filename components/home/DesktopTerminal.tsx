'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtCompact, fmtPct, fmtPrice, fmtUsd, pnlClass } from '@/lib/client/format';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { Skeleton, TokenAvatar } from '@/components/ui/bits';
import { TokenView } from '@/components/token/TokenView';
import { useHideBalances } from '@/lib/client/privacy-store';
import { useSheet } from '@/components/wallet/sheet-store';

const TABS = [['tokens', 'Tokens'], ['watchlist', 'Watchlist'], ['holdings', 'Holdings'], ['traders', 'Traders']] as const;
const CHIPS = [['crypto', 'Crypto'], ['trending', 'Trending'], ['gainers', 'Gainers'], ['losers', 'Losers'], ['volume', 'Volume'], ['liquid', 'Liquid']] as const;

/** Large-screen home: token list on the left, chart + trade panel for the selected token on the right. */
export function DesktopTerminal() {
  const { hidden, hydrate, toggle } = useHideBalances();
  useEffect(hydrate, [hydrate]);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('tokens');
  const [chip, setChip] = useState<(typeof CHIPS)[number][0]>('crypto');
  const [sel, setSel] = useState<string | null>(null);
  const pf = useQuery({ queryKey: ['portfolio'], queryFn: () => api<any>('/portfolio'), refetchInterval: 15_000 });
  const trend = useQuery({ queryKey: ['trending'], queryFn: () => api<{ tokens: any[] }>('/trending'), staleTime: 30_000, retry: false });
  const majors = useQuery({ queryKey: ['majors'], queryFn: () => api<{ tokens: any[]; reference?: any[] }>('/markets/majors'), staleTime: 30_000, retry: false });
  const watch = useQuery({ queryKey: ['watchlist-home'], queryFn: () => api<{ items: any[] }>('/watchlist'), retry: false });
  const board = useQuery({ queryKey: ['leaderboard-home'], queryFn: () => api<{ items: any[] }>('/leaderboard?window=7d'), retry: false });

  const tokens = useMemo(() => {
    const t = [...((chip === 'crypto' ? majors.data?.tokens : trend.data?.tokens) ?? [])]; const n = (v: any) => Number(v) || 0;
    if (chip === 'gainers') t.sort((a, b) => n(b.change24h) - n(a.change24h));
    if (chip === 'losers') t.sort((a, b) => n(a.change24h) - n(b.change24h));
    if (chip === 'volume') t.sort((a, b) => n(b.volume24h) - n(a.volume24h));
    if (chip === 'liquid') t.sort((a, b) => n(b.liquidityUsd) - n(a.liquidityUsd));
    return t;
  }, [trend.data, majors.data, chip]);
  const t = pf.data?.totals;
  const total = t ? Number(t.balancesUsd) + Number(t.positionsUsd) : 0;
  const m = (v: string) => (hidden ? '••••' : v);
  const mint = sel ?? tokens[0]?.mint ?? null;

  const Item = ({ k, logo, symbol, sub, price, ch, onPick }: { k: string; onPick?: () => void; logo?: string | null; symbol: string; sub: string; price: string; ch: number | null }) => (
    <li><button onClick={() => (onPick ? onPick() : setSel(k))} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/[.06] ${mint === k ? 'bg-white/[.09]' : ''}`}>
      <TokenAvatar src={logo} symbol={symbol} size={36} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{symbol}</span><span className="num block truncate text-[11px] text-muted">{sub}</span></span>
      <span className="text-right"><span className="num block text-sm font-semibold">{price}</span><span className={`num block text-[11px] font-semibold ${pnlClass(ch)}`}>{ch == null ? '—' : fmtPct(ch)}</span></span>
    </button></li>);

  return (
    <div className="grid grid-cols-[300px_minmax(0,1fr)] gap-4">
      <aside className="card sticky top-[72px] flex h-[calc(100vh-92px)] min-h-0 flex-col overflow-hidden p-0">
        <div className="p-3 pb-0">
        <div className="card-hero p-4">
          <div className="flex items-center justify-between text-xs text-white/75"><span>Total balance</span>
            <button onClick={toggle} aria-label={hidden ? 'Show balances' : 'Hide balances'} className="rounded-full p-1 hover:bg-white/10"><Icon name={hidden ? 'eyeOff' : 'eye'} size={15} /></button></div>
          {pf.isLoading ? <Skeleton className="mt-1 h-9 w-40" /> : <p className="num text-3xl font-bold tracking-tight">{m(fmtUsd(total))}</p>}
          {t && <p className="text-xs"><span className={`num font-semibold ${pnlClass(t.unrealizedPnlUsd)}`}>{m(fmtUsd(t.unrealizedPnlUsd, { sign: true }))}</span> <span className="text-white/60">unrealized</span></p>}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button onClick={() => useSheet.getState().open('deposit')} className="btn-primary !py-2 text-sm"><Icon name="arrowDL" size={15} />Deposit</button>
            <button onClick={() => useSheet.getState().open('withdraw')} className="btn-ghost !py-2 text-sm"><Icon name="arrowUR" size={15} />Withdraw</button>
          </div>
        </div>
        </div>
        <div className="flex gap-4 border-b border-white/[.07] px-4" role="tablist">
          {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 py-2.5 text-[13px] font-bold ${tab === k ? 'border-brand text-white' : 'border-transparent text-muted hover:text-white'}`}>{l}</button>)}
        </div>
        {tab === 'tokens' && <div className="flex gap-1.5 overflow-x-auto px-3 pt-3 [scrollbar-width:none]">{CHIPS.map(([k, l]) => <button key={k} onClick={() => setChip(k)} className={`chip shrink-0 !px-3 !py-1 ${chip === k ? 'chip-on' : ''}`}>{l}</button>)}</div>}
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
          {tab === 'tokens' && ((chip === 'crypto' ? majors.isLoading : trend.isLoading) ? <Skeleton className="h-40" /> : [...(chip === 'crypto' ? (majors.data?.reference ?? []) : []).map((k: any) => <Item key={`ref-${k.symbol}`} k={`ref-${k.symbol}`} onPick={() => useSheet.getState().open('swap', { symbol: k.symbol, name: k.name })} symbol={k.symbol} logo={k.imageUrl} sub={`${k.name} · trade`} price={fmtPrice(k.priceUsd)} ch={k.change24h == null ? null : Number(k.change24h)} />), ...tokens.map((k: any) => <Item key={k.mint} k={k.mint} symbol={k.symbol} logo={k.imageUrl} sub={k.wrapped ? `${k.name} · wrapped` : chip === 'crypto' ? k.name : `Vol ${fmtCompact(k.volume24h)} · Liq ${fmtCompact(k.liquidityUsd)}`} price={fmtPrice(k.priceUsd)} ch={k.change24h == null ? null : Number(k.change24h)} />)])}
          {tab === 'watchlist' && ((watch.data?.items ?? []).length === 0 ? <li className="p-4 text-sm text-muted">Star a token to follow it here.</li> : watch.data!.items.map((k: any) => <Item key={k.mint} k={k.mint} symbol={k.symbol} logo={k.logo_url} sub={k.marketCap ? `MC ${fmtCompact(k.marketCap)}` : `Vol ${fmtCompact(k.volume24h)}`} price={fmtPrice(k.priceUsd)} ch={k.change24h == null ? null : Number(k.change24h)} />))}
          {tab === 'holdings' && ((pf.data?.positions ?? []).length === 0 ? <li className="p-4 text-sm text-muted">No positions yet. Pick a token and buy.</li> : [...pf.data.positions].filter((p: any) => Number(p.qty) > 1e-9).sort((a: any, b: any) => Number(b.valueUsd) - Number(a.valueUsd)).map((p: any) => {
            const cost = Number(p.avgCostUsd) * Number(p.qty); const pct = cost > 0 ? (Number(p.unrealizedPnlUsd) / cost) * 100 : null;
            return <Item key={p.mint} k={p.mint} symbol={p.symbol} logo={p.logo} sub={`${m(String(p.qty))} · ${m(fmtUsd(p.valueUsd))}`} price={m(fmtUsd(p.unrealizedPnlUsd, { sign: true }))} ch={pct} />; }))}
          {tab === 'traders' && (board.data?.items ?? []).map((r: any) => (
            <li key={r.handle}><Link href={`/u/${r.handle}`} className="flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-white/[.06]">
              <Avatar handle={String(r.handle)} size={36} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">@{r.handle}</span><span className="block text-[11px] text-muted">#{r.rank} · {r.win_rate != null ? `${Math.round(Number(r.win_rate))}% win` : '7d'}</span></span>
              <span className={`num text-sm font-semibold ${pnlClass(r.pnl_usd)}`}>{fmtUsd(r.pnl_usd, { sign: true })}</span></Link></li>))}
        </ul>
      </aside>
      <section className="min-w-0">{mint ? <TokenView key={mint} mint={mint} /> : <Skeleton className="h-96 rounded-3xl" />}</section>
    </div>
  );
}
