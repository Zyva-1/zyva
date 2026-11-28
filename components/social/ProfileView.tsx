'use client';
import { Avatar } from '@/components/ui/Avatar';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPct, fmtPrice, fmtUsd, pnlClass, timeAgo } from '@/lib/client/format';
import { Empty, Skeleton } from '@/components/ui/bits';
import { FollowButton } from '@/components/social/FollowButton';

export function ProfileView({ handle }: { handle: string }) {
  const { data, isLoading, error } = useQuery({ queryKey: ['trader', handle], queryFn: () => api<any>(`/traders/${handle}`), retry: false, refetchInterval: 20_000 });
  if (isLoading) return <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-48" /></div>;
  if (error || !data) return <Empty title="Trader not found" hint="This profile doesn’t exist or isn’t public." href="/social" cta="Back" />;
  const s = data.stats;
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-4 p-5">
        <Avatar handle={handle} size={64} />
        <div className="min-w-0 flex-1"><h1 className="text-xl font-bold">@{data.handle}</h1>
          <p className="text-sm text-muted">{data.bio || 'No bio yet'}</p>
          <p className="mt-1 text-xs text-muted">{data.followers} followers · {data.following} following · joined {new Date(data.joinedAt).toLocaleDateString()}</p></div>
        <div className="w-full sm:w-auto">{!data.isOwner ? <FollowButton handle={data.handle} following={data.isFollowing} /> : <Link href="/settings" className="btn-ghost">Edit profile</Link>}</div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="lg:order-1">
        <h2 className="mb-2 font-semibold">Recent trades</h2>
        {data.recentTrades.length === 0 ? <Empty title="No visible trades yet" /> : (
          <div className="card divide-y divide-line text-sm">
            {data.recentTrades.map((t: any) => (
              <Link key={t.id} href={`/trade/${t.mint}`} className="flex items-center justify-between px-4 py-3 hover:bg-panel2">
                <span><span className={t.side === 'buy' ? 'text-up' : 'text-down'}>{t.side === 'buy' ? '+ Buy' : '− Sell'}</span> <b>{t.symbol}</b> <span className="text-xs text-muted">· {timeAgo(t.block_time)} ago</span></span>
                <span className="num text-right">{data.isOwner && <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.open(`/api/v1/share/${t.order_id}`, '_blank'); }} className="mb-0.5 block text-xs text-brand underline">Share card</button>}{fmtUsd(t.gross_usd)} {t.pnl_usd != null && <span className={`block text-xs ${pnlClass(t.pnl_usd)}`}>{fmtUsd(t.pnl_usd, { sign: true })}</span>}</span>
              </Link>
            ))}
          </div>
        )}
      </section>
      <div className="lg:order-2 card grid grid-cols-2 gap-4 p-5 sm:grid-cols-4 lg:grid-cols-1 lg:self-start">
        <M k="Realized PnL · 7d" v={fmtUsd(s.realizedPnlUsd.d7, { sign: true })} c={pnlClass(s.realizedPnlUsd.d7)} />
        <M k="Realized PnL · 30d" v={fmtUsd(s.realizedPnlUsd.d30, { sign: true })} c={pnlClass(s.realizedPnlUsd.d30)} />
        <M k="Realized PnL · all" v={fmtUsd(s.realizedPnlUsd.all, { sign: true })} c={pnlClass(s.realizedPnlUsd.all)} />
        <M k="Win rate" v={s.closedTrades ? `${s.winRate.toFixed(0)}%` : '—'} />
        <M k="Return (closed)" v={s.closedTrades ? fmtPct(s.returnPct) : '—'} c={pnlClass(s.returnPct)} />
        <M k="Trades" v={String(data.tradeCount)} />
        <M k="Best trade" v={s.bestTrade ? `${s.bestTrade.symbol} ${fmtUsd(s.bestTrade.pnlUsd, { sign: true })}` : '—'} c={pnlClass(s.bestTrade?.pnlUsd)} />
      </div>

      </div>
      <p className="text-[11px] text-muted">{data.disclaimer}</p>
    </div>
  );
}
const M = ({ k, v, c = '' }: { k: string; v: string; c?: string }) => <div><p className="text-xs text-muted">{k}</p><p className={`num mt-0.5 font-semibold ${c}`}>{v}</p></div>;
