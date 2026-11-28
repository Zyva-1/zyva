'use client';
import { Suspense, useEffect, useState } from 'react';
import { useTrade } from '@/components/trade/store';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { Empty, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { PriceChart } from '@/components/token/PriceChart';
import { fmtPct, fmtPrice, pnlClass } from '@/lib/client/format';
import { TradePanel } from '@/components/trade/TradePanel';
import { TokenPickerModal } from '@/components/token/TokenPicker';
import { useSheet } from '@/components/wallet/sheet-store';

const SOL = 'So11111111111111111111111111111111111111112';

function Swap() {
  const sp = useSearchParams(); const router = useRouter();
  const q = sp.get('q') ?? '';
  const mint = sp.get('mint');
  const [pick, setPick] = useState(false);
  useEffect(() => { useTrade.getState().set({ side: 'buy', amount: '', percent: null }); }, [mint]);
  const trending = useQuery({ queryKey: ['trending'], queryFn: () => api<{ tokens: any[] }>('/trending'), staleTime: 30_000 });
  const chosen = mint ?? (q.length >= 2 ? null : trending.data?.tokens?.find((t) => t.mint !== SOL)?.mint ?? null);
  const info = useQuery({ queryKey: ['token', chosen], queryFn: () => api<any>(`/tokens/${chosen}`), enabled: !!chosen });
  const tk = info.data?.token;
  const mk = info.data?.market;
  const list = (trending.data?.tokens ?? []).slice(0, 8);
  return (
    <div className="mx-auto grid max-w-md grid-cols-1 gap-5 lg:max-w-none lg:grid-cols-[440px_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">Swap</h1>
          <button className="btn-ghost !px-4 !py-2 text-xs" onClick={() => useSheet.getState().open('deposit')}>Deposit</button></div>
        {!tk ? (info.isLoading || trending.isLoading ? <Skeleton className="h-80 rounded-3xl" /> : <Empty title="Choose a token to swap" hint="Search any Solana token or pick from what is trending." />) :
          <TradePanel key={chosen!} mint={chosen!} symbol={tk.symbol} decimals={tk.decimals} blocked={tk.blocked} onPickToken={() => setPick(true)} />}
        {!tk && <button className="btn-primary w-full" onClick={() => setPick(true)}>Choose token</button>}
        {tk && <button onClick={() => router.push(`/trade/${chosen}`)} className="w-full text-center text-xs text-muted hover:text-white lg:hidden">View {tk.symbol} chart and details ›</button>}
      </div>

      <div className="hidden min-w-0 space-y-4 lg:block">
        {tk && mk && (
          <div className="flex flex-wrap items-center gap-3">
            <TokenAvatar src={tk.logo} symbol={tk.symbol} size={44} />
            <div className="min-w-0 flex-1"><p className="text-xl font-bold">{tk.symbol}</p><p className="truncate text-sm text-muted">{tk.name}</p></div>
            <div className="text-right"><p className="num text-2xl font-bold">{fmtPrice(mk.priceUsd)}</p><p className={`num text-sm font-semibold ${pnlClass(mk.change.h24)}`}>{fmtPct(mk.change.h24)}</p></div>
            <button onClick={() => router.push(`/trade/${chosen}`)} className="btn-ghost !px-4 !py-2 text-sm">Full details ›</button>
          </div>)}
        {chosen && <div className="[&_[class*='lg:h-']]:lg:!h-[360px] [&_[class*='lg:h-']]:lg:!min-h-0"><PriceChart key={chosen} mint={chosen} /></div>}
        <section className="card p-4">
          <h2 className="mb-2 text-sm font-semibold">Trending, tap to swap</h2>
          <ul className="grid gap-1 xl:grid-cols-2">
            {list.map((k: any) => (
              <li key={k.mint}><button onClick={() => router.replace(`/trade?mint=${k.mint}`)} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[.06] ${chosen === k.mint ? 'bg-white/[.08]' : ''}`}>
                <TokenAvatar src={k.imageUrl} symbol={k.symbol} size={32} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{k.symbol}</span>
                <span className="text-right text-xs"><span className="num block">{fmtPrice(k.priceUsd)}</span><span className={`num ${pnlClass(k.change24h)}`}>{fmtPct(k.change24h)}</span></span>
              </button></li>))}
          </ul>
        </section>
      </div>
      {pick && <TokenPickerModal current={chosen ?? undefined} onClose={() => setPick(false)} onPick={(t) => { setPick(false); router.replace(`/trade?mint=${t.mint}`); }} />}
    </div>
  );
}
export default function TradeIndex() { return <Suspense><Swap /></Suspense>; }
