'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtUsd, pnlClass } from '@/lib/client/format';
import { Empty, ErrorNote, Skeleton } from '@/components/ui/bits';
import { FollowButton } from '@/components/social/FollowButton';
import { useAuth } from '@/lib/client/auth';
import { Avatar } from '@/components/ui/Avatar';

const WINDOWS = [['24h', '24h'], ['7d', '7 days'], ['30d', '30 days'], ['all', 'All time']] as const;
const MEDAL = ['🥇', '🥈', '🥉'];
const COLS = 'lg:grid lg:grid-cols-[56px_minmax(200px,1.6fr)_repeat(4,minmax(90px,1fr))_150px] lg:gap-3';

export default function Leaderboard() {
  const [w, setW] = useState('7d');
  const { me } = useAuth();
  const q = useQuery({ queryKey: ['leaderboard', w], queryFn: () => api<any>(`/leaderboard?window=${w}`), refetchInterval: 60_000 });
  const items: any[] = q.data?.items ?? [];
  const top = items.slice(0, 3);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">Top traders</h1><p className="text-sm text-muted">Ranked by realized PnL from public Zyva trades</p></div>
        <div className="flex gap-1 rounded-full bg-white/[.06] p-1">{WINDOWS.map(([k, l]) => <button key={k} onClick={() => setW(k)} className={`rounded-full px-4 py-1.5 text-sm ${w === k ? 'bg-brand font-semibold text-bg' : 'text-muted hover:text-white'}`}>{l}</button>)}</div>
      </div>
      <ErrorNote error={q.error} />
      {q.isLoading && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}
      {q.data && items.length === 0 && <Empty title="No ranked traders yet" hint="Traders appear after 3+ closed trades in this window, with a public profile." />}

      {top.length > 0 && (
        <div className="hidden gap-4 lg:grid lg:grid-cols-3">
          {top.map((t) => (
            <Link key={t.handle} href={`/u/${t.handle}`} className={`card relative flex flex-col items-center p-6 text-center transition hover:border-brand/50 ${t.rank === 1 ? 'border-brand/40 bg-brand/[.06]' : ''}`}>
              <span className="absolute left-4 top-4 text-2xl">{MEDAL[t.rank - 1]}</span>
              <Avatar handle={String(t.handle)} size={88} />
              <p className="mt-3 text-lg font-bold">@{t.handle}</p>
              <p className={`num mt-1 text-3xl font-bold ${pnlClass(t.pnl_usd)}`}>{fmtUsd(t.pnl_usd, { sign: true })}</p>
              <p className="mt-2 text-xs text-muted">{t.win_rate}% win rate · {t.sells} closed · {t.followers} followers</p>
            </Link>))}
        </div>)}

      {items.length > 0 && (
        <div className="card overflow-hidden">
          <div className={`hidden border-b border-white/[.07] px-5 py-3 text-xs font-semibold text-muted ${COLS}`}><span>Rank</span><span>Trader</span><span>PnL</span><span>Win rate</span><span>Closed</span><span>Followers</span><span /></div>
          <ul className="divide-y divide-white/[.05]">
            {items.map((t) => (
              <li key={t.handle} className={`flex items-center gap-3 px-4 py-3 hover:bg-white/[.04] lg:px-5 ${COLS}`}>
                <span className="relative shrink-0 lg:static"><span className="lg:hidden"><Avatar handle={String(t.handle)} size={40} /></span>
                  <span className="absolute -bottom-1 -right-1 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-bg bg-panel2 px-1 text-[11px] font-bold lg:static lg:border-0 lg:bg-transparent lg:text-sm lg:text-muted">{MEDAL[t.rank - 1] ?? t.rank}</span></span>
                <div className="flex min-w-0 flex-1 items-center gap-3 lg:flex-none"><span className="hidden lg:block"><Avatar handle={String(t.handle)} size={36} /></span>
                  <div className="min-w-0"><Link href={`/u/${t.handle}`} className="block truncate font-semibold hover:underline">@{t.handle}</Link>
                    <p className="truncate text-xs text-muted lg:hidden">{t.win_rate}% win · {t.sells} closed</p></div></div>
                <p className={`num shrink-0 text-sm font-bold lg:text-base ${pnlClass(t.pnl_usd)}`}>{fmtUsd(t.pnl_usd, { sign: true })}</p>
                <span className="num hidden text-sm lg:block">{t.win_rate}%</span>
                <span className="num hidden text-sm lg:block">{t.sells}</span>
                <span className="num hidden text-sm lg:block">{t.followers}</span>
                <span className="flex shrink-0 justify-end max-lg:[&_button]:!px-3 max-lg:[&_button]:!py-1.5 max-lg:[&_button]:!text-xs">{me && me.handle !== t.handle && <FollowButton handle={t.handle} following={t.is_following} />}</span>
              </li>))}
          </ul>
        </div>)}
      <p className="text-[11px] text-muted">{q.data?.disclaimer} Only public profiles with at least 3 closed trades are ranked.</p>
    </div>
  );
}
