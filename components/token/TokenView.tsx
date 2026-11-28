'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { fmtCompact, fmtPct, fmtPrice, pnlClass } from '@/lib/client/format';
import { RiskBadge, Skeleton, TokenAvatar, ErrorNote, CopyMint } from '@/components/ui/bits';
import { PriceChart } from '@/components/token/PriceChart';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';
import { useSheet } from '@/components/wallet/sheet-store';
import { fmtUsd } from '@/lib/client/format';
import { WatchStar } from '@/components/token/WatchStar';
import { AlertBell } from '@/components/alerts/AlertBell';
import { Avatar } from '@/components/ui/Avatar';
import { TokenPicker } from '@/components/token/TokenPicker';
import { LiveTrades, MarketStats } from '@/components/token/MarketPanel';

export function TokenView({ mint }: { mint: string }) {
  const { me } = useAuth();
  const { data, error, isLoading } = useQuery({ queryKey: ['token', mint], queryFn: () => api<any>(`/tokens/${mint}`), refetchInterval: 5_000 });
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-96" /></div>;
  if (error || !data) return <ErrorNote error={error ?? new Error('Token not found')} />;
  const { token, market: m } = data;
  const ch = (v: number | null) => <span className={`num ${pnlClass(v)}`}>{fmtPct(v)}</span>;

  const tile = (k: string, v: React.ReactNode) => <div className="rounded-xl bg-white/[.05] px-4 py-2"><p className="text-[11px] text-muted">{k}</p><p className="num text-sm font-bold">{v}</p></div>;
  return (
    <div className="space-y-4">
      {/* Phone: logo + name on the left, price on the right; the address and buttons sit on their own row underneath so nothing is squeezed. */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-3 lg:items-center">
        <TokenAvatar src={token.logo} symbol={token.symbol} size={48} />
        <div className="min-w-0 flex-1 lg:max-w-xs lg:flex-none">
          <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-bold leading-tight">{token.symbol}<RiskBadge level={token.risk.level} reasons={token.risk.reasons} /></h1>
          <p className="mt-0.5 flex items-center gap-2 text-sm text-muted"><span className="truncate">{token.name}</span><span className="hidden shrink-0 lg:inline-flex"><CopyMint mint={mint} /></span></p>
        </div>
        <div className="shrink-0 text-right lg:hidden"><p className="num text-2xl font-bold leading-tight">{fmtPrice(m.priceUsd)}</p>{ch(m.change.h24)}</div>
        <div className="hidden flex-1 gap-2 lg:flex">
          {tile('Price', fmtPrice(m.priceUsd))}{tile('Market cap', fmtCompact(m.marketCap ?? m.fdv))}{tile('24H change', ch(m.change.h24))}{tile('Volume', fmtCompact(m.volume24h))}{tile('Liquidity', fmtCompact(m.liquidityUsd))}
        </div>
        <div className="flex w-full items-center gap-2 lg:w-auto">
          <span className="shrink-0 whitespace-nowrap lg:hidden"><CopyMint mint={mint} /></span>
          <div className="ml-auto flex shrink-0 gap-2"><span className="lg:hidden"><TokenPicker symbol={token.symbol} /></span><WatchStar mint={mint} /><AlertBell mint={mint} /></div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4 lg:col-start-1">
          <PriceChart mint={mint} />
          <div className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4 lg:hidden">
            <Stat k="Market cap" v={fmtCompact(m.marketCap ?? m.fdv)} />
            <Stat k="Liquidity" v={fmtCompact(m.liquidityUsd)} />
            <Stat k="24h volume" v={fmtCompact(m.volume24h)} />
            <Stat k="DEX" v={m.dex} />
          </div>
          <MarketStats m={m} />
          <LiveTrades mint={mint} symbol={token.symbol} />
          <div className="grid gap-4 xl:grid-cols-2">
            <RecentTrades mint={mint} />
            <Holders mint={mint} price={Number(m.priceUsd)} symbol={token.symbol} />
            {token.risk.reasons?.length > 0 && (
              <div className="card p-4">
                <h2 className="mb-2 text-sm font-semibold">Risk notes</h2>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted">{token.risk.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>
              </div>)}
          </div>
        </div>
        <aside id="trade-panel" className="space-y-3 max-lg:order-first lg:col-start-2 lg:row-start-1 lg:sticky lg:top-[72px] lg:self-start">
          {me ? <TradeCard mint={mint} symbol={token.symbol} price={m.priceUsd} blocked={token.blocked} />
            : <div className="card p-6 text-center"><p className="font-semibold">Sign in to trade {token.symbol}</p><Link href={`/login?next=/trade/${mint}`} className="btn-primary mt-4">Sign in</Link></div>}
          <p className="text-[11px] text-muted">Memecoins are extremely volatile. Never trade more than you can afford to lose. Not financial advice.</p>
        </aside>
      </div>
    </div>
  );
}

/** Position + Buy/Sell/Deposit actions. Buy and Sell open the swap pop-up. */
function TradeCard({ mint, symbol, price, blocked }: { mint: string; symbol: string; price: number | string; blocked?: boolean }) {
  const pf = useQuery({ queryKey: ['portfolio'], queryFn: () => api<any>('/portfolio'), refetchInterval: 20_000 });
  const pos = pf.data?.positions?.find((p: any) => p.mint === mint);
  const cash = pf.data?.balances?.filter((b: any) => Number(b.amount) > 0) ?? [];
  const up = pos && Number(pos.unrealizedPnlUsd) >= 0;
  return (
    <div className="card space-y-4 p-4">
      <div className="grid grid-cols-2 gap-3">
        <button disabled={blocked} onClick={() => useSwapSheet.getState().open(mint, 'buy')} className="btn-up !py-3.5 text-base">Buy</button>
        <button disabled={blocked || !pos} onClick={() => useSwapSheet.getState().open(mint, 'sell')} className="btn-down !py-3.5 text-base disabled:opacity-40">Sell</button>
      </div>
      {blocked && <p className="text-xs text-down">This token is blocked for safety reasons.</p>}
      <div className="rounded-2xl bg-white/[.04] p-3 text-sm">
        <p className="mb-1 text-xs text-muted">Your position</p>
        {pos ? (<>
          <p className="num text-lg font-bold">{fmtUsd(pos.valueUsd)}</p>
          <p className="num text-xs text-muted">{String(pos.qty)} {symbol} · avg {fmtPrice(pos.avgCostUsd)}</p>
          <p className={`num mt-1 text-xs font-semibold ${up ? 'text-up' : 'text-down'}`}>{fmtUsd(pos.unrealizedPnlUsd, { sign: true })} unrealized</p>
        </>) : <p className="text-muted">You don&apos;t hold any {symbol} yet.</p>}
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-white/[.04] p-3 text-sm">
        <span className="text-muted">Available {cash.length ? cash.map((b: any) => `${b.amount} ${b.asset}`).join(' · ') : '0'}</span>
        <button onClick={() => useSheet.getState().open('deposit')} className="font-semibold text-brand">Deposit</button>
      </div>
    </div>
  );
}

/** Top Zyva traders currently holding this token (public profiles only). */
function Holders({ mint, price, symbol }: { mint: string; price: number; symbol: string }) {
  const { data } = useQuery({ queryKey: ['holders', mint], queryFn: () => api<{ items: any[] }>(`/tokens/${mint}/holders`), refetchInterval: 30_000, retry: false });
  if (!data?.items?.length) return null;
  return (
    <div className="card p-4">
      <h2 className="mb-2 text-sm font-semibold">Top Zyva holders</h2>
      <ul className="divide-y divide-white/[.06] text-sm">
        {data.items.map((h) => {
          const val = Number(h.qty) * price; const cost = Number(h.avg_cost_usd) * Number(h.qty); const pnl = val - cost;
          return (
            <li key={h.handle} className="flex items-center gap-3 py-2">
              <Avatar handle={String(h.handle)} size={30} />
              <Link href={`/u/${h.handle}`} className="min-w-0 flex-1"><span className="block truncate font-semibold hover:underline">@{h.handle}</span><span className="num block text-xs text-muted">avg {fmtPrice(h.avg_cost_usd)}</span></Link>
              <span className="text-right"><span className="num block">{fmtUsd(val)}</span>{cost > 0 && <span className={`num block text-xs ${pnl >= 0 ? 'text-up' : 'text-down'}`}>{fmtUsd(pnl, { sign: true })}</span>}</span>
            </li>);
        })}
      </ul>
      <p className="mt-2 text-[11px] text-muted">Zyva traders with a public profile holding {symbol}. Not all on-chain holders.</p>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: React.ReactNode }) {
  return <div><p className="text-xs text-muted">{k}</p><p className="num mt-0.5 font-semibold">{v}</p></div>;
}

/** Recent trades tape from Zyva users' fills on this token (public profiles only). */
function RecentTrades({ mint }: { mint: string }) {
  const { data } = useQuery({ queryKey: ['tape', mint], queryFn: () => api<{ items: any[] }>(`/tokens/${mint}/trades`), refetchInterval: 10_000 });
  if (!data?.items?.length) return null;
  return (
    <div className="card p-4">
      <h2 className="mb-2 text-sm font-semibold">Recent Zyva trades</h2>
      <ul className="divide-y divide-line text-sm">
        {data.items.map((t) => (
          <li key={t.id} className="flex items-center justify-between py-2">
            <span className="flex items-center gap-2"><Avatar handle={String(t.handle)} size={26} /><Link className="text-muted hover:text-white" href={`/u/${t.handle}`}>@{t.handle}</Link> <span className={t.side === 'buy' ? 'text-up' : 'text-down'}>{t.side === 'buy' ? 'bought' : 'sold'}</span></span>
            <span className="num">{fmtCompact(Number(t.gross_usd))}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
