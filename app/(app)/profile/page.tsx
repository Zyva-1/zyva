'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { fmtPct, fmtUsd, pnlClass, short } from '@/lib/client/format';
import { Avatar } from '@/components/ui/Avatar';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useSheet } from '@/components/wallet/sheet-store';

const LINKS: [string, IconName, string, string][] = [
  ['/perps', 'trending', 'Perps', 'Long and short with leverage'],
  ['/transactions', 'clock', 'Transactions', 'Deposits, withdrawals and trades'],
  ['/watchlist', 'star', 'Watchlist', 'Tokens you follow'],
  ['/rewards', 'gift', 'Invite & rewards', 'Earn when friends trade'],
  ['/leaderboard', 'crown', 'Leaderboard', 'Top traders this week'],
  ['/settings', 'settings', 'Settings', 'Privacy, notifications, security'],
  ['/support', 'help', 'Support', 'Get help'],
];

export default function Profile() {
  const { me, signOut } = useAuth();
  const [copied, setCopied] = useState(false);
  const pf = useQuery({ queryKey: ['portfolio'], queryFn: () => api<any>('/portfolio'), refetchInterval: 20_000 });
  const hist = useQuery({ queryKey: ['profile-recent'], queryFn: () => api<{ items: any[] }>('/wallet/history'), retry: false });
  if (!me) return null;
  const t = pf.data?.totals;
  const copy = async () => { try { await navigator.clipboard.writeText(me.wallet_address ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ } };
  const tiles: [string, string, string][] = t ? [
    ['Total balance', fmtUsd(Number(t.balancesUsd) + Number(t.positionsUsd)), ''],
    ['Unrealized PnL', fmtUsd(t.unrealizedPnlUsd, { sign: true }), pnlClass(t.unrealizedPnlUsd)],
    ['Realized PnL', fmtUsd(t.realizedPnlUsd, { sign: true }), pnlClass(t.realizedPnlUsd)],
    ['Win rate', t.closedTrades ? `${t.winRate.toFixed(0)}%` : '—', ''],
    ['Return', t.closedTrades ? fmtPct(t.returnPct) : '—', pnlClass(t.returnPct)],
    ['Closed trades', String(t.closedTrades ?? 0), ''],
  ] : [];
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <section className="card-hero flex flex-wrap items-center gap-4 p-5 sm:p-6">
          <Avatar handle={me.handle} size={80} />
          <div className="min-w-0 flex-1"><p className="truncate text-2xl font-bold">@{me.handle}</p>
            {me.wallet_address && <button onClick={copy} className="num mt-1 flex items-center gap-1.5 text-xs text-white/70 hover:text-white"><Icon name={copied ? 'check' : 'copy'} size={13} />{copied ? 'Copied' : short(me.wallet_address)}</button>}</div>
          <div className="flex gap-2"><button onClick={() => useSheet.getState().open('deposit')} className="btn-primary !px-5 !py-2 text-sm">Deposit</button><Link href={`/u/${me.handle}`} className="btn-ghost !px-4 !py-2 text-sm">Public profile</Link></div>
        </section>
        {tiles.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{tiles.map(([k, v, c]) => <div key={k} className="card p-4"><p className="text-xs text-muted">{k}</p><p className={`num mt-1 text-xl font-bold ${c}`}>{v}</p></div>)}</div>}
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Recent activity</h2><Link href="/transactions" className="text-xs text-muted hover:text-white">See all</Link></div>
          {(hist.data?.items ?? []).length === 0 ? <p className="text-sm text-muted">Deposits, withdrawals and trades appear here.</p> : (
            <ul className="divide-y divide-white/[.06]">
              {hist.data!.items.slice(0, 6).map((i, k) => (
                <li key={k} className="flex items-center gap-3 py-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[.05]"><Icon name={i.kind === 'deposit' ? 'arrowDL' : i.kind === 'withdrawal' ? 'arrowUR' : 'swap'} size={17} /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold capitalize">{i.kind} · {i.asset}</span><span className="block truncate text-xs text-muted">{i.detail ?? ''}</span></span>
                  {i.usd && <span className="num text-sm font-semibold">{fmtUsd(i.usd)}</span>}
                </li>))}
            </ul>)}
        </section>
      </div>
      <div className="space-y-4 lg:self-start">
        <ul className="card divide-y divide-white/[.06] overflow-hidden">
          {LINKS.map(([h, i, l, d]) => (
            <li key={h}><Link href={h} className="flex items-center gap-3 px-4 py-3.5 hover:bg-white/[.04]">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand/15 text-brand"><Icon name={i} size={18} /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{l}</span><span className="block text-xs text-muted">{d}</span></span>
              <span className="text-muted">›</span></Link></li>))}
        </ul>
        <button onClick={() => signOut()} className="btn-ghost w-full !text-down">Sign out</button>
      </div>
    </div>
  );
}
