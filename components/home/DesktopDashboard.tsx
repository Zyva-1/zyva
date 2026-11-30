'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useQueries, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPct, fmtPrice, fmtUsd, pnlClass } from '@/lib/client/format';
import { Icon } from '@/components/ui/Icon';
import { LiveTrades, MarketStats } from '@/components/token/MarketPanel';
import { CopyMint, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { PriceChart } from '@/components/token/PriceChart';
import { TradePanel } from '@/components/trade/TradePanel';
import { useTrade } from '@/components/trade/store';
import { useHideBalances } from '@/lib/client/privacy-store';
import { useSheet } from '@/components/wallet/sheet-store';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';
import { useDash } from './dash-store';
import { useMultichain } from './use-multichain';

const SOL_MINT = 'So11111111111111111111111111111111111111112';

const SORTS = [['default', 'Default'], ['gainers', 'Top gainers'], ['losers', 'Top losers'], ['price', 'Price']] as const;

function Spark({ closes, up }: { closes: number[]; up: boolean }) {
  if (closes.length < 2) return <svg viewBox="0 0 112 30" className="h-8 w-28 opacity-30" aria-hidden><line x1="2" y1="15" x2="110" y2="15" stroke="#8b93b8" strokeWidth="1.4" strokeDasharray="3 4" /></svg>;
  const lo = Math.min(...closes), hi = Math.max(...closes), r = hi - lo || 1;
  const pts = closes.map((c, i) => `${((i / (closes.length - 1)) * 112).toFixed(1)},${(30 - ((c - lo) / r) * 28 - 1).toFixed(1)}`).join(' ');
  return <svg viewBox="0 0 112 30" className="h-8 w-28" aria-hidden><polyline points={pts} fill="none" stroke={up ? '#22c55e' : '#ef4444'} strokeWidth="1.6" strokeLinejoin="round" /></svg>;
}

/** Large-screen home: balance, statistics chart, fast swap, and a market table with 7-day sparklines. */
export function DesktopDashboard() {
  const { hidden, hydrate, toggle } = useHideBalances();
  useEffect(hydrate, [hydrate]);
  const { mint: picked, pick } = useDash();
  useEffect(() => { useDash.getState().setActive(true); return () => { useDash.getState().setActive(false); useDash.getState().pick(null); }; }, []);
  const [tab, setTab] = useState<'markets' | 'details'>('markets');
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>('default');
  const pf = useQuery({ queryKey: ['portfolio'], queryFn: () => api<any>('/portfolio'), refetchInterval: 15_000 });
  const majors = useQuery({ queryKey: ['majors'], queryFn: () => api<{ tokens: any[]; reference?: any[] }>('/markets/majors'), staleTime: 30_000, retry: false });
  const trend = useQuery({ queryKey: ['trending'], queryFn: () => api<{ tokens: any[] }>('/trending'), staleTime: 30_000, retry: false });

  const mc = useMultichain();
  const mj = majors.data?.tokens ?? [];
  const by = (s: string) => mj.find((x) => x.symbol === s);
  // Bitcoin and Ethereum are not on Solana: they are shown with their real price only, and swapped for real through Cross-chain.
  const refs = (majors.data?.reference ?? []).map((x: any) => ({ ...x, reference: true }));
  const chosen = (picked ? mj.find((x) => x.mint === picked) ?? { mint: picked, symbol: '', imageUrl: null } : by('SOL') ?? { mint: SOL_MINT, symbol: 'SOL', imageUrl: null }) as any;
  const info = useQuery({ queryKey: ['token', chosen?.mint], queryFn: () => api<any>(`/tokens/${chosen!.mint}`), enabled: !!chosen });
  const sym: string = info.data?.token?.symbol ?? chosen?.symbol ?? '';
  // Searching or picking a token jumps to its details; clearing it returns to the Markets list.
  useEffect(() => { setTab(picked ? 'details' : 'markets'); }, [picked]);
  // Picking a token from the list always starts a BUY, whatever was open before.
  useEffect(() => {
    if (!chosen?.mint) return;
    useTrade.getState().set({ side: 'buy', amount: '', percent: null });
  }, [chosen?.mint]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pay with whatever the user actually holds: SOL first, else USDC (SOL itself is paid for with USDC).
  useEffect(() => {
    if (!chosen?.mint || !pf.data) return;
    const has = (a: string) => Number(pf.data.balances.find((b: any) => b.asset === a)?.amount ?? 0) > 0;
    const qa = chosen.mint === SOL_MINT ? 'USDC' : has('SOL') ? 'SOL' : has('USDC') ? 'USDC' : 'SOL';
    useTrade.getState().set({ quoteAsset: qa });
  }, [chosen?.mint, pf.data ? 1 : 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const n = (v: any) => Number(v) || 0;
    const all = [...refs, ...mj.filter((x) => x.symbol !== 'USDT'), ...(trend.data?.tokens ?? []).slice(0, 8)].slice(0, 40);
    if (sort === 'gainers') all.sort((a, b) => n(b.change24h) - n(a.change24h));
    if (sort === 'losers') all.sort((a, b) => n(a.change24h) - n(b.change24h));
    if (sort === 'price') all.sort((a, b) => n(b.priceUsd) - n(a.priceUsd));
    return all;
  }, [mj, refs.length, trend.data, sort]);
  // Previews wait a moment so the main chart and trade panel get the browser's connections first, then ask again while a line is still being prepared.
  const [sparksOn, setSparksOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSparksOn(true), 1500); return () => clearTimeout(t); }, []);
  const sparks = useQueries({ queries: rows.map((r, i) => ({ enabled: sparksOn && i < 24, queryKey: ['spark', r.mint], queryFn: () => api<{ candles: any[]; pending?: boolean }>(`/tokens/${r.mint}/candles?tf=1h&spark=1`), staleTime: 1_800_000, gcTime: 3_600_000, retry: 1, refetchInterval: (q: any) => (q.state.data?.pending ? 4000 : false) })) });

  const t = pf.data?.totals;
  const total = (t ? Number(t.balancesUsd) + Number(t.positionsUsd) : 0) + (mc.data?.totalUsd ?? 0);
  const m = (v: string) => (hidden ? '••••' : v);
  const holdings = useMemo(() => {
    const bal = (pf.data?.balances ?? []).map((b: any) => ({ key: b.asset, symbol: b.asset, name: b.asset === 'SOL' ? 'Solana' : b.asset === 'USDC' ? 'USD Coin' : 'Tether', usd: Number(b.usd), logo: null as string | null }));
    const pos = (pf.data?.positions ?? []).filter((p: any) => Number(p.qty) > 1e-9).map((p: any) => ({ key: p.mint, symbol: p.symbol, name: p.name, usd: Number(p.valueUsd), logo: p.logo as string | null, sheetSymbol: p.mint as string }));
    // Coins on other chains (Bitcoin, Ethereum, Tron, ...) are added to the same row as the coin of the same name: USDC on Solana + USDC on Base = one USDC row.
    const held = [...bal, ...pos];
    for (const c of mc.data?.holdings ?? []) {
      if (c.amount <= 0) continue;
      const row = held.find((h) => h.symbol === c.symbol);
      if (row) row.usd += c.usd;
      else held.push({ key: `${c.chain}:${c.symbol}`, symbol: c.symbol, name: c.name, usd: c.usd, logo: null });
    }
    // a wallet always lists the main coins, even at $0, so people see what they can receive
    const names: Record<string, string> = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', USDC: 'USD Coin' };
    // use the same real logo the Market list shows, for held and empty coins alike
    const mlogo = (sym: string) => (by(sym)?.imageUrl as string | undefined) ?? null;
    const core = Object.keys(names).map((sym) => { const h = held.find((x) => x.symbol === sym); return h ? { ...h, logo: h.logo ?? mlogo(sym) } : { key: sym, symbol: sym, name: names[sym], usd: 0, logo: mlogo(sym) }; });
    const extra = held.filter((h) => !(h.symbol in names) && h.usd > 0).sort((a, b) => b.usd - a.usd);
    return [...core, ...extra];
  }, [pf.data, mj, mc.data]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <div className="flex gap-2">
          {(['BTC', 'ETH', 'SOL'] as const).map((s) => { const x = by(s) ?? refs.find((r: any) => r.symbol === s); return x ? <span key={s} className="chip !px-4 !py-1.5 text-sm"><b>{s}</b> <span className={`num ${pnlClass(x.change24h)}`}>{fmtPct(x.change24h)}</span></span> : null; })}
        </div>
      </div>

      <div className="grid grid-cols-[300px_minmax(0,1fr)] gap-4 xl:grid-cols-[300px_minmax(0,1fr)_300px]">
        <section className="card-hero flex h-[470px] flex-col p-5">
          <div className="flex items-center justify-between"><p className="flex items-center gap-2 text-sm font-semibold"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15"><Icon name="wallet" size={16} /></span>My balance</p>
            <button onClick={toggle} aria-label={hidden ? 'Show balances' : 'Hide balances'} className="rounded-full bg-white/10 p-2 hover:bg-white/20"><Icon name={hidden ? 'eyeOff' : 'eye'} size={15} /></button></div>
          {pf.isLoading ? <Skeleton className="mt-4 h-12 w-52" /> : <p className="num mt-4 text-4xl font-bold tracking-tight">{m(fmtUsd(total))}</p>}
          {t && <p className="mt-1 text-sm"><span className={`num rounded-full bg-black/25 px-2.5 py-0.5 font-semibold ${pnlClass(t.unrealizedPnlUsd)}`}>{m(fmtUsd(t.unrealizedPnlUsd, { sign: true }))}</span> <span className="text-white/60">unrealized</span></p>}
          <ul className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 [scrollbar-width:thin]">
            {holdings.slice(0, 8).map((h: any) => (
              <li key={h.key}>
                <button onClick={() => useSheet.getState().open(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(h.sheetSymbol ?? '') ? 'sell' : 'deposit', { symbol: h.sheetSymbol ?? h.symbol, name: h.name, logo: h.logo })} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-1 text-left hover:bg-white/10" aria-label={`${h.name}: sell, deposit or withdraw`}>
                  <TokenAvatar src={h.logo} symbol={h.symbol} size={36} />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{h.name}</span><span className="block text-xs text-white/60">{h.symbol}</span></span>
                  <span className="num text-sm font-semibold">{m(fmtUsd(h.usd))}</span>
                </button>
              </li>))}
          </ul>
          {holdings.length > 8 && <Link href="/assets" className="mt-2 block rounded-xl bg-white/10 py-2 text-center text-xs font-semibold hover:bg-white/20">View all {holdings.length} assets →</Link>}
          <div className="grid grid-cols-2 gap-3 pt-4">
            <button onClick={() => useSheet.getState().open('deposit')} className="btn-primary !py-2.5 text-sm"><Icon name="arrowDL" size={16} />Deposit</button>
            <button onClick={() => useSheet.getState().open('withdraw')} className="btn-ghost !py-2.5 text-sm"><Icon name="arrowUR" size={16} />Withdraw</button>
          </div>
        </section>

        <section className="min-w-0 [&>.card]:h-full">
          {chosen ? <PriceChart key={chosen.mint} mint={chosen.mint} compact header={
            <div className="mb-3 flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-2 font-semibold"><TokenAvatar src={info.data?.token?.logo ?? chosen?.imageUrl} symbol={sym || '?'} size={32} /><span className="truncate">{sym || 'Statistics'}{info.data?.token?.name && <span className="ml-2 text-sm font-normal text-muted">{info.data.token.name}</span>}</span><CopyMint mint={chosen.mint} className="shrink-0" /></div>
              <div className="flex shrink-0 gap-1 rounded-full bg-white/[.06] p-1">{(['SOL', 'JUP', 'BONK'] as const).map((s) => <button key={s} onClick={() => pick(by(s)?.mint ?? null)} className={`rounded-full px-4 py-1 text-xs font-semibold ${sym === s ? 'bg-white text-bg' : 'text-muted hover:text-white'}`}>{s}</button>)}</div></div>} />
            : (majors.isError || (majors.isSuccess && mj.length === 0))
              ? <div className="card flex h-full min-h-[390px] flex-col items-center justify-center gap-3 p-6 text-center"><p className="font-semibold">Market data is not loading</p><p className="max-w-xs text-xs text-muted">The price feed did not answer. Check your connection and try again.</p><button className="btn-ghost !px-6 !py-2 text-sm" onClick={() => majors.refetch()}>Try again</button></div>
              : <Skeleton className="h-full min-h-[390px] rounded-3xl" />}
        </section>

        <aside className="col-span-2 grid grid-cols-2 content-start items-start gap-4 xl:col-span-1 xl:row-span-3 xl:grid-cols-1">
          <section className="card p-4">
            <p className="mb-3 flex items-center gap-2 font-semibold"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand/15 text-brand"><Icon name="swap" size={16} /></span>Fast action{sym && <span className="text-sm font-normal text-muted">· {sym}</span>}</p>
            {chosen && info.data?.token ? <TradePanel key={chosen.mint} mint={chosen.mint} symbol={info.data.token.symbol} decimals={info.data.token.decimals} blocked={info.data.token.blocked} /> : <Skeleton className="h-96" />}
          </section>
          <Link href="/rewards" className="card-hero block p-5">
            <p className="text-xl font-bold leading-snug">Invite friends to Zyva</p>
            <p className="mt-2 text-sm text-white/75">Share your link and see who joins and starts trading.</p>
            <span className="btn-primary mt-4 w-full !py-2.5 text-sm">Get my invite link</span>
          </Link>
        </aside>

        <div className="col-span-2 flex gap-2">
          {([['markets', 'Markets'], ['details', `${sym || 'Token'} details & live trades`]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`rounded-full px-5 py-2 text-sm font-semibold transition ${tab === k ? 'bg-white text-bg' : 'bg-white/[.06] text-muted hover:text-white'}`}>{label}</button>))}
        </div>

        {tab === 'details' && chosen && (info.data?.market
          ? <section className="col-span-2 grid grid-cols-[minmax(0,320px)_minmax(0,1fr)] gap-4"><MarketStats m={info.data.market} /><LiveTrades mint={chosen.mint} symbol={sym} /></section>
          : <section className="card col-span-2 p-6 text-center text-sm text-muted">{info.isLoading ? 'Loading token details…' : 'No market data for this token yet.'}</section>)}

        {tab === 'markets' && <section className="card col-span-2 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold">Markets</h2>
            <label className="flex items-center gap-2 text-xs text-muted">Sort
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="rounded-full border border-white/10 bg-white/[.06] px-3 py-1.5 text-xs text-white outline-none">{SORTS.map(([k, l]) => <option key={k} value={k} className="bg-bg">{l}</option>)}</select></label>
          </div>
          <div className="grid grid-cols-[minmax(160px,1.4fr)_1fr_130px_1fr_100px] items-center gap-3 border-b border-white/[.07] pb-3 text-xs font-semibold text-muted"><span>Currency</span><span>Price</span><span>7 days</span><span>24h change</span><span className="text-right">Action</span></div>
          {rows.length === 0 && !majors.isLoading && <p className="py-10 text-center text-sm text-muted">No market data yet. The price feed is not answering, try again in a moment.</p>}
          <ul className="max-h-[560px] divide-y divide-white/[.05] overflow-y-auto pr-1">
            {rows.map((r, i) => {
              const closes = (sparks[i]?.data?.candles ?? []).slice(-168).map((c: any) => Number(c.close));
              const up = Number(r.change24h) >= 0;
              return (
                <li key={r.mint} className="grid grid-cols-[minmax(160px,1.4fr)_1fr_130px_1fr_100px] items-center gap-3 py-3 hover:bg-white/[.03]">
                  {r.reference ? <button onClick={() => useSheet.getState().open('swap')} className="flex items-center gap-3 text-left"><TokenAvatar src={r.imageUrl} symbol={r.symbol} size={34} /><span><span className="block font-semibold">{r.symbol}</span><span className="block text-xs text-muted">{r.name}</span></span></button> : <Link href={`/trade/${r.mint}`} className="flex items-center gap-3"><TokenAvatar src={r.imageUrl} symbol={r.symbol} size={34} /><span><span className="block font-semibold">{r.symbol}</span><span className="block text-xs text-muted">{r.name}</span></span></Link>}
                  <span className="num font-semibold">{fmtPrice(r.priceUsd)}</span>
                  <Spark closes={closes} up={up} />
                  <span className={`num text-sm font-semibold ${pnlClass(r.change24h)}`}>{fmtPct(r.change24h)}</span>
                  <span className="flex justify-end"><button onClick={() => (r.reference ? useSheet.getState().open('swap') : useSwapSheet.getState().open(r.mint, 'buy'))} className="rounded-full bg-brand px-5 py-1.5 text-xs font-bold text-bg hover:brightness-110">{r.reference ? 'Swap' : 'Trade'}</button></span>
                </li>);
            })}
          </ul>
        </section>}
      </div>
    </div>
  );
}
