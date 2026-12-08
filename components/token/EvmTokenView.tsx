'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { fmtCompact, fmtPct, fmtPrice, pnlClass, timeAgo } from '@/lib/client/format';
import { ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { EvmTradePanel } from '@/components/token/EvmTradePanel';

const EXPLORER: Record<string, string> = { base: 'https://basescan.org/token/', ethereum: 'https://etherscan.io/token/', bsc: 'https://bscscan.com/token/' };

/** A coin on Base, Ethereum or BNB Chain: price, chart, safety notes and the buy / sell panel. */
export function EvmTokenView({ chain, address }: { chain: string; address: string }) {
  const { me } = useAuth();
  const q = useQuery({ queryKey: ['evm-token', chain, address], queryFn: () => api<any>(`/evm/token/${chain}/${address}`), refetchInterval: 10_000, retry: false });
  if (q.isLoading) return <div className="space-y-4"><Skeleton className="h-16" /><Skeleton className="h-96" /></div>;
  if (q.error || !q.data) return <div className="space-y-3"><ErrorNote error={q.error ?? new Error('We could not find that coin.')} /><Link href="/trending" className="btn-ghost">Back</Link></div>;
  const { pair: p, security: sec, chainName, enabled, buyBlocked } = q.data;
  const tile = (k: string, v: React.ReactNode) => <div className="rounded-xl bg-white/[.05] px-4 py-2"><p className="text-[11px] text-muted">{k}</p><p className="num text-sm font-bold">{v}</p></div>;
  const age = p.pairCreatedAt ? timeAgo(new Date(p.pairCreatedAt).toISOString()) : null;
  const warnings: string[] = [...(sec?.notes ?? [])];
  if (p.liquidityUsd < 50_000) warnings.push('Very small market. Prices can swing wildly and it can be hard to sell.');
  if (age && Date.now() - Number(p.pairCreatedAt) < 86_400_000) warnings.push('This coin is less than a day old. New coins are the most likely to be scams.');
  if (sec && !sec.checked) warnings.push('We could not run our scam check just now. Be extra careful.');
  if ((sec?.buyTax ?? 0) > 0.02 || (sec?.sellTax ?? 0) > 0.02) warnings.push(`Trading fees built into this coin: ${Math.round((sec.buyTax ?? 0) * 100)}% to buy, ${Math.round((sec.sellTax ?? 0) * 100)}% to sell. Your trade shows what you get after them.`);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-3 lg:items-center">
        <TokenAvatar src={p.imageUrl} symbol={p.symbol} size={48} />
        <div className="min-w-0 flex-1 lg:max-w-xs lg:flex-none">
          <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-bold leading-tight">{p.symbol}<span className="rounded-full border border-white/15 bg-white/[.06] px-2 py-0.5 text-xs font-semibold text-muted">{chainName}</span></h1>
          <p className="mt-0.5 truncate text-sm text-muted">{p.name}</p>
        </div>
        <div className="shrink-0 text-right lg:hidden"><p className="num text-2xl font-bold leading-tight">{fmtPrice(p.priceUsd)}</p><span className={`num ${pnlClass(p.change.h24)}`}>{fmtPct(p.change.h24)}</span></div>
        <div className="hidden flex-1 gap-2 lg:flex">
          {tile('Price', fmtPrice(p.priceUsd))}{tile('Market cap', fmtCompact(p.marketCap ?? p.fdv))}{tile('24H change', <span className={pnlClass(p.change.h24)}>{fmtPct(p.change.h24)}</span>)}{tile('Volume', fmtCompact(p.volume24h))}{tile('Liquidity', fmtCompact(p.liquidityUsd))}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4 lg:col-start-1">
          <div className="card overflow-hidden p-0">
            <iframe title={`${p.symbol} chart`} src={`https://dexscreener.com/${chain}/${p.pairAddress}?embed=1&theme=dark&trades=0&info=0`} className="h-[420px] w-full border-0" loading="lazy" />
          </div>
          <div className="card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4 lg:hidden">
            {[['Market cap', fmtCompact(p.marketCap ?? p.fdv)], ['Liquidity', fmtCompact(p.liquidityUsd)], ['24h volume', fmtCompact(p.volume24h)], ['Exchange', p.dex]].map(([k, v]) => <div key={k}><p className="text-[11px] text-muted">{k}</p><p className="num text-sm font-bold capitalize">{v}</p></div>)}
          </div>
          {warnings.length > 0 && (
            <div className="card space-y-1 p-4">
              <h2 className="text-sm font-semibold">Be careful</h2>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted">{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
            </div>)}
          <div className="card flex flex-wrap items-center justify-between gap-2 p-4 text-xs text-muted">
            <span className="min-w-0 break-all">Coin address: <span className="text-white">{p.mint}</span></span>
            <a className="underline" href={`${EXPLORER[chain]}${p.mint}`} target="_blank" rel="noreferrer">View on explorer</a>
          </div>
        </div>
        <aside className="space-y-3 max-lg:order-first lg:col-start-2 lg:row-start-1 lg:sticky lg:top-[72px] lg:self-start">
          {!enabled
            ? <div className="card p-6 text-center"><p className="font-semibold">Trading on {chainName} is not open yet</p><p className="mt-1 text-sm text-muted">You can look at this coin, but buying and selling opens soon.</p></div>
            : me
              ? <EvmTradePanel chain={chain} address={p.mint} symbol={p.symbol} priceUsd={p.priceUsd} chainName={chainName} buyBlocked={buyBlocked} />
              : <div className="card p-6 text-center"><p className="font-semibold">Sign in to trade {p.symbol}</p><Link href={`/login?next=/trade/evm/${chain}/${p.mint}`} className="btn-primary mt-4">Sign in</Link></div>}
          <p className="text-[11px] text-muted">Memecoins are extremely volatile. Never trade more than you can afford to lose. Not financial advice.</p>
        </aside>
      </div>
    </div>
  );
}
