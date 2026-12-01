'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPct, fmtPrice, fmtUsd, pnlClass, timeAgo } from '@/lib/client/format';
import { FollowButton } from '@/components/social/FollowButton';
import { useAuth } from '@/lib/client/auth';
import { Avatar } from '@/components/ui/Avatar';
import { Empty, ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';

const LABEL: Record<string, string> = { buy: 'bought', sell: 'sold', new_position: 'opened a position in', closed_position: 'closed a position in' };

function FindTraders() {
  const [term, setTerm] = useState('');
  const t = term.trim().replace(/^@/, '');
  const r = useQuery({ queryKey: ['trader-search', t], queryFn: () => api<{ items: any[] }>(`/traders/search?q=${encodeURIComponent(t)}`), enabled: t.length >= 2 });
  return (
    <div className="space-y-2">
      <input className="input" placeholder="Find a trader by @handle" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Find a trader" />
      {t.length >= 2 && (
        <ul className="space-y-2">
          {r.isLoading && <Skeleton className="h-12" />}
          <ErrorNote error={r.error} />
          {r.data?.items.map((u) => (
            <li key={u.handle}><Link href={`/u/${u.handle}`} className="card flex items-center justify-between p-3 text-sm hover:bg-panel2"><span className="flex items-center gap-3 font-semibold"><Avatar handle={String(u.handle)} size={36} />@{u.handle}</span><span className="text-xs text-muted">{u.trades} trade{u.trades === 1 ? '' : 's'}</span></Link></li>
          ))}
          {r.data && r.data.items.length === 0 && <li className="text-sm text-muted">No traders found for &ldquo;{t}&rdquo;.</li>}
        </ul>
      )}
    </div>
  );
}

function Side() {
  const { me } = useAuth();
  const board = useQuery({ queryKey: ['leaderboard-home'], queryFn: () => api<{ items: any[] }>('/leaderboard?window=7d'), retry: false });
  const trend = useQuery({ queryKey: ['trending'], queryFn: () => api<{ tokens: any[] }>('/trending'), staleTime: 30_000, retry: false });
  return (
    <aside className="hidden space-y-4 lg:block">
      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Traders to follow</h2><Link href="/leaderboard" className="text-xs text-muted hover:text-white">See all</Link></div>
        <ul className="space-y-3">
          {(board.data?.items ?? []).slice(0, 5).map((t: any) => (
            <li key={t.handle} className="flex items-center gap-3">
              <Avatar handle={String(t.handle)} size={40} />
              <Link href={`/u/${t.handle}`} className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">@{t.handle}</span><span className={`num block text-xs ${pnlClass(t.pnl_usd)}`}>{fmtUsd(t.pnl_usd, { sign: true })} · 7d</span></Link>
              {me && me.handle !== t.handle && <FollowButton handle={t.handle} following={t.is_following} />}
            </li>))}
        </ul>
      </section>
      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Trending now</h2><Link href="/trending" className="text-xs text-muted hover:text-white">See all</Link></div>
        <ul className="space-y-1">
          {(trend.data?.tokens ?? []).slice(0, 6).map((k: any) => (
            <li key={k.mint}><Link href={`/trade/${k.mint}`} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/[.05]">
              <TokenAvatar src={k.imageUrl} symbol={k.symbol} size={32} />
              <span className="flex-1 text-sm font-semibold">{k.symbol}</span>
              <span className="text-right text-xs"><span className="num block">{fmtPrice(k.priceUsd)}</span><span className={`num ${pnlClass(k.change24h)}`}>{fmtPct(k.change24h)}</span></span></Link></li>))}
        </ul>
      </section>
    </aside>
  );
}

/** Newest public traders on Zyva, with a Follow button. Shown so the page is never empty. */
function NewTraders() {
  const { me } = useAuth();
  const r = useQuery({ queryKey: ['traders-new'], queryFn: () => api<{ items: any[] }>('/traders/new'), staleTime: 60_000, retry: false });
  const items = r.data?.items ?? [];
  if (r.isLoading) return <Skeleton className="h-16" />;
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="pt-2 text-sm font-semibold text-muted">New on Zyva</h2>
      <ul className="space-y-2">
        {items.map((t: any) => (
          <li key={t.handle} className="card flex items-center gap-3 p-3">
            <Avatar handle={String(t.handle)} size={44} />
            <Link href={`/u/${t.handle}`} className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">@{t.handle}</span>
              <span className="block text-xs text-muted">Joined {timeAgo(t.created_at)} ago{t.trades > 0 ? ` · ${t.trades} trade${t.trades === 1 ? '' : 's'}` : ''}</span>
            </Link>
            {me && me.handle !== t.handle && <FollowButton handle={t.handle} following={t.is_following} />}
          </li>))}
      </ul>
    </section>);
}

export default function Social() {
  const q = useInfiniteQuery({
    queryKey: ['feed'], initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<{ items: any[]; nextCursor: string | null }>(`/feed${pageParam ? `?cursor=${pageParam}` : ''}`),
    getNextPageParam: (l) => l.nextCursor, refetchInterval: 20_000,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
    <div className="space-y-3">
      <FindTraders />
      <h2 className="pt-2 text-sm font-semibold text-muted">Activity from traders you follow</h2>
      <ErrorNote error={q.error} />
      {q.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}
      {!q.isLoading && items.length === 0 && <Empty title="Your feed is empty" hint="Follow traders to see their trades here. Tap Follow on anyone below." />}
      <ul className="space-y-2">
        {items.map((i) => (
          <li key={i.id} className="card flex items-center gap-3 p-3">
            <Avatar handle={String(i.handle)} size={44} />
            <div className="min-w-0 flex-1 text-sm">
              <p><Link href={`/u/${i.handle}`} className="font-semibold hover:underline">@{i.handle}</Link> {LABEL[i.kind]} <b>{i.symbol}</b> <span className="num text-muted">· {fmtUsd(i.usd_value)}</span></p>
              <p className="text-xs text-muted">{timeAgo(i.created_at)} ago{i.pnl_usd != null && <> · <span className={pnlClass(i.pnl_usd)}>{fmtUsd(i.pnl_usd, { sign: true })} realized</span></>}</p>
            </div>
            <Link href={i.action.href} className="btn-ghost !px-3 !py-1.5 text-xs">View token</Link>
          </li>
        ))}
      </ul>
      {q.hasNextPage && <button className="btn-ghost w-full" onClick={() => q.fetchNextPage()}>Load more</button>}
      <NewTraders />
      <p className="text-[11px] text-muted">Trader activity is shown for information only. It is not financial advice and is never copied automatically.</p>
    </div>
    <Side />
    </div>
  );
}
