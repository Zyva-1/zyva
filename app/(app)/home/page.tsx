'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtCompact, fmtPct, fmtPrice, fmtUsd, pnlClass, timeAgo } from '@/lib/client/format';
import { Avatar } from '@/components/ui/Avatar';
import { Empty, ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { Icon } from '@/components/ui/Icon';
import { useHideBalances } from '@/lib/client/privacy-store';
import { useSheet, openCoin } from '@/components/wallet/sheet-store';
import { useDesktop } from '@/lib/client/use-desktop';
import { DesktopDashboard } from '@/components/home/DesktopDashboard';
import { useMultichain } from '@/components/home/use-multichain';
import { useAssets } from '@/components/home/use-assets';

const VERB: Record<string, string> = { buy: 'bought', sell: 'sold', new_position: 'opened', closed_position: 'closed' };
const TABS = [['tokens', 'Market'], ['watchlist', 'Watchlist']] as const;
const CHIPS = [['crypto', 'Crypto'], ['trending', 'Trending'], ['gainers', 'Top gainers'], ['losers', 'Top losers'], ['volume', 'Most traded'], ['liquid', 'Most liquid']] as const;

function Row({ href, logo, symbol, sub, price, ch, onClick }: { href?: string; logo?: string | null; symbol: string; sub: string; price: string; ch: number | null; onClick?: () => void }) {
  const cls = 'flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-white/[.05]';
  const body = (<>
      <TokenAvatar src={logo} symbol={symbol} size={44} />
      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{symbol}</span><span className="num block truncate text-xs text-muted">{sub}</span></span>
      <span className="text-right"><span className="num block font-semibold">{price}</span><span className={`num block text-xs font-semibold ${pnlClass(ch)}`}>{ch == null ? '—' : fmtPct(ch)}</span></span>
    </>);
  return <li>{onClick ? <button onClick={onClick} className={cls}>{body}</button> : <Link href={href ?? '#'} className={cls}>{body}</Link>}</li>;
}

export default function Home() {
  const desktop = useDesktop();
  return desktop ? <DesktopDashboard /> : <MobileHome />;
}

function MobileHome() {
  const { hidden, hydrate, toggle } = useHideBalances();
  useEffect(hydrate, [hydrate]);
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('tokens');
  const [chip, setChip] = useState<(typeof CHIPS)[number][0]>('crypto');
  // The "get started" card can be closed for good once someone has read it, to give the page more room.
  const [tipsGone, setTipsGone] = useState(false);
  useEffect(() => { try { setTipsGone(localStorage.getItem('zyva_tips_closed') === '1'); } catch { /* storage unavailable: just show it */ } }, []);
  const closeTips = () => { setTipsGone(true); try { localStorage.setItem('zyva_tips_closed', '1'); } catch { /* ignore */ } };
  const pf = useQuery({ queryKey: ['portfolio'], queryFn: () => api<any>('/portfolio'), refetchInterval: 15_000 });
  const mc = useMultichain();
  const { assets } = useAssets();
  const trend = useQuery({ queryKey: ['trending'], queryFn: () => api<{ tokens: any[] }>('/trending'), staleTime: 30_000, retry: false });
  const majors = useQuery({ queryKey: ['majors'], queryFn: () => api<{ tokens: any[]; reference?: any[] }>('/markets/majors'), staleTime: 30_000, retry: false });
  const watch = useQuery({ queryKey: ['watchlist-home'], queryFn: () => api<{ items: any[] }>('/watchlist'), retry: false });
  const board = useQuery({ queryKey: ['leaderboard-home'], queryFn: () => api<{ items: any[] }>('/leaderboard?window=7d'), retry: false });
  const feed = useQuery({ queryKey: ['feed-mini'], queryFn: () => api<{ items: any[] }>('/feed'), retry: false });

  const tokens = useMemo(() => {
    const t = [...((chip === 'crypto' ? majors.data?.tokens : trend.data?.tokens) ?? [])];
    const n = (v: any) => Number(v) || 0;
    if (chip === 'gainers') t.sort((a, b) => n(b.change24h) - n(a.change24h));
    if (chip === 'losers') t.sort((a, b) => n(a.change24h) - n(b.change24h));
    if (chip === 'volume') t.sort((a, b) => n(b.volume24h) - n(a.volume24h));
    if (chip === 'liquid') t.sort((a, b) => n(b.liquidityUsd) - n(a.liquidityUsd));
    return t;
  }, [trend.data, majors.data, chip]);

  if (pf.isLoading) return <div className="space-y-3"><Skeleton className="h-52 rounded-3xl" /><Skeleton className="h-64 rounded-3xl" /></div>;
  if (pf.error) return <ErrorNote error={pf.error} />;
  const t = pf.data.totals;
  const total = Number(t.balancesUsd) + Number(t.positionsUsd) + (mc.data?.totalUsd ?? 0);
  const m = (v: string) => (hidden ? '••••' : v);
  const positions = [...pf.data.positions].filter((p: any) => Number(p.qty) > 1e-9).sort((a: any, b: any) => Number(b.valueUsd) - Number(a.valueUsd));
  const cash = pf.data.balances.filter((b: any) => Number(b.amount) > 0);
  const top = (board.data?.items ?? []).slice(0, 8);
  // coins held on other chains (Bitcoin, Ethereum, ...), one row per coin, apart from the Solana cash rows already listed
  const otherCoins = Object.values((mc.data?.holdings ?? []).filter((h: any) => h.amount > 0 && !cash.some((b: any) => b.asset === h.symbol))
    .reduce((acc: Record<string, { symbol: string; name: string; amount: number; usd: number }>, h: any) => {
      const r = acc[h.symbol] ?? (acc[h.symbol] = { symbol: h.symbol, name: h.name, amount: 0, usd: 0 }); r.amount += h.amount; r.usd += h.usd; return acc;
    }, {}));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        <section className="card-hero p-5">
          <div className="flex items-center gap-2 text-sm text-white/75">Total balance
            <button onClick={toggle} aria-label={hidden ? 'Show balances' : 'Hide balances'} className="rounded-full p-1 hover:bg-white/10"><Icon name={hidden ? 'eyeOff' : 'eye'} size={16} /></button></div>
          <p className="num mt-1 text-5xl font-bold tracking-tight">{m(fmtUsd(total))}</p>
          <p className="mt-1 text-sm"><span className={`num font-semibold ${pnlClass(t.unrealizedPnlUsd)}`}>{m(fmtUsd(t.unrealizedPnlUsd, { sign: true }))}</span> <span className="text-white/60">unrealized</span></p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <button onClick={() => useSheet.getState().open('deposit')} className="btn-primary !py-3.5 text-base"><Icon name="arrowDL" size={18} />Deposit</button>
            <button onClick={() => useSheet.getState().open('withdraw')} className="btn-ghost !py-3.5 text-base"><Icon name="arrowUR" size={18} />Withdraw</button>
          </div>
        </section>

        {assets.length > 0 && (
          <section>
            <div className="mb-1 flex items-center justify-between px-1"><h2 className="font-bold">Your assets</h2><span className="text-xs text-muted">{assets.length} {assets.length === 1 ? 'asset' : 'assets'}</span></div>
            <ul>
              {assets.slice(0, 2).map((a) => a.mint
                ? <Row key={a.key} href={`/trade/${a.mint}`} symbol={a.symbol} logo={a.logo} sub={m(a.amountText)} price={m(fmtUsd(a.usd))} ch={a.ch} />
                : <li key={a.key}><button onClick={() => openCoin(a.sheet)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2.5 text-left hover:bg-white/[.05]">
                    <TokenAvatar src={a.logo} symbol={a.symbol} size={44} />
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{a.symbol}</span><span className="num block truncate text-xs text-muted">{m(a.amountText)}</span></span>
                    <span className="num font-semibold">{m(fmtUsd(a.usd))}</span></button></li>)}
            </ul>
            {assets.length > 2 && <Link href="/assets" className="mt-1 block rounded-2xl border border-white/10 bg-white/[.04] py-2.5 text-center text-sm font-semibold hover:bg-white/[.08]">View all {assets.length} assets</Link>}
          </section>)}

        {total === 0 && positions.length === 0 && !tipsGone && (
          <section className="card relative space-y-3 p-5">
            <button type="button" onClick={closeTips} aria-label="Close this tip" title="Close" className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-white"><Icon name="x" size={16} /></button>
            <h2 className="pr-8 font-bold">Get started in 3 steps</h2>
            {[['1', 'Deposit SOL or USDC', 'Send funds to your Zyva wallet address.'], ['2', 'Pick a token', 'Browse trending or follow a top trader.'], ['3', 'Buy in one tap', 'The fee is always shown before you confirm.']].map(([n, t, b]) => (
              <p key={n} className="flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand/15 text-sm font-bold text-brand">{n}</span><span><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-muted">{b}</span></span></p>))}
          </section>)}

        {top.length > 0 && (
          <section>
            <div className="mb-2 flex items-center justify-between px-1"><h2 className="font-bold">Weekly top traders</h2><Link href="/leaderboard" className="text-xs text-muted hover:text-white">See all</Link></div>
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 [scrollbar-width:none]">
              {top.map((r: any) => (
                <Link key={r.handle} href={`/u/${r.handle}`} className="card w-40 shrink-0 snap-start p-4 hover:border-brand/50">
                  <div className="flex items-center gap-2"><Avatar handle={String(r.handle)} size={34} /><span className="num text-xs text-muted">#{r.rank}</span></div>
                  <p className="mt-2 truncate text-sm font-semibold">@{r.handle}</p>
                  <p className={`num text-lg font-bold ${pnlClass(r.pnl_usd)}`}>{fmtUsd(r.pnl_usd, { sign: true })}</p>
                  <p className="text-[11px] text-muted">{r.win_rate != null ? `${Math.round(Number(r.win_rate))}% win rate` : '7-day PnL'}</p>
                </Link>))}
            </div>
          </section>)}

        <section>
          <div className="mb-3 flex gap-5 border-b border-white/[.08] px-1" role="tablist">
            {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px border-b-2 pb-2.5 text-sm font-bold transition ${tab === k ? 'border-brand text-white' : 'border-transparent text-muted hover:text-white'}`}>{l}</button>)}
          </div>

          {tab === 'tokens' && (<>
            <div className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 [scrollbar-width:none]">
              {CHIPS.map(([k, l]) => <button key={k} onClick={() => setChip(k)} className={`chip shrink-0 !px-4 !py-1.5 ${chip === k ? 'chip-on' : ''}`}>{l}</button>)}
            </div>
            {(chip === 'crypto' ? majors.isLoading : trend.isLoading) ? <Skeleton className="h-64" /> : tokens.length === 0 ? <Empty title="No tokens right now" hint="Try again in a moment." /> : (
              <ul>{chip === 'crypto' && (majors.data?.reference ?? []).map((k: any) => <Row key={`ref-${k.symbol}`} onClick={() => useSheet.getState().open('swap', { symbol: k.symbol, name: k.name })} symbol={k.symbol} logo={k.imageUrl} sub={`${k.name} · tap to trade`} price={fmtPrice(k.priceUsd)} ch={k.change24h == null ? null : Number(k.change24h)} />)}{tokens.map((k: any) => <Row key={k.pool ?? k.mint} href={`/trade/${k.mint}`} symbol={k.symbol} logo={k.imageUrl} sub={k.wrapped ? `${k.name} · wrapped on Solana` : chip === 'crypto' ? `${k.name} · Vol ${fmtCompact(k.volume24h)}` : `Vol ${fmtCompact(k.volume24h)} · Liq ${fmtCompact(k.liquidityUsd)}`} price={fmtPrice(k.priceUsd)} ch={k.change24h == null ? null : Number(k.change24h)} />)}</ul>)}
          </>)}

          {tab === 'watchlist' && (watch.isLoading ? <Skeleton className="h-40" /> : (watch.data?.items ?? []).length === 0
            ? <Empty title="Your watchlist is empty" hint="Tap the star on any token to follow it." href="/trending" cta="Browse tokens" />
            : <ul>{watch.data!.items.map((k: any) => <Row key={k.mint} href={`/trade/${k.mint}`} symbol={k.symbol} logo={k.logo_url} sub={k.marketCap ? `MC ${fmtCompact(k.marketCap)}` : `Vol ${fmtCompact(k.volume24h)}`} price={fmtPrice(k.priceUsd)} ch={k.change24h == null ? null : Number(k.change24h)} />)}</ul>)}

        </section>
      </div>

      <aside className="space-y-4">
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Following</h2><Link href="/social" className="text-xs text-muted hover:text-white">See all</Link></div>
          {feed.data && feed.data.items.length > 0 ? (
            <ul className="space-y-3">
              {feed.data.items.slice(0, 5).map((f: any) => (
                <li key={f.id}><Link href={f.action?.href ?? `/trade/${f.mint}`} className="flex items-center gap-3">
                  <Avatar handle={String(f.handle)} size={40} />
                  <span className="min-w-0 flex-1 text-sm"><span className="text-muted">@{f.handle}</span> {VERB[f.kind] ?? f.kind} <span className="font-semibold">{f.symbol}</span>
                    <span className="num block text-xs text-muted">{fmtUsd(f.usd_value)} · {timeAgo(f.created_at)}</span></span>
                  {f.pnl_usd && <span className={`num text-xs font-semibold ${pnlClass(f.pnl_usd)}`}>{fmtUsd(f.pnl_usd, { sign: true })}</span>}
                </Link></li>))}
            </ul>
          ) : <p className="text-sm text-muted">Follow traders to see what they do here.</p>}
        </section>
      </aside>
    </div>
  );
}
