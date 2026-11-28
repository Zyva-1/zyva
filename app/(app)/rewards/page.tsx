'use client';
import { Avatar } from '@/components/ui/Avatar';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtUsd, timeAgo } from '@/lib/client/format';
import { ErrorNote, Skeleton } from '@/components/ui/bits';

export default function Rewards() {
  const q = useQuery({ queryKey: ['rewards'], queryFn: () => api<any>('/rewards') });
  const [copied, setCopied] = useState(false);
  if (q.isLoading) return <Skeleton className="h-48" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const d = q.data;
  const copy = async () => { try { await navigator.clipboard.writeText(d.link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {} };
  const share = () => (navigator.share ? navigator.share({ title: 'Join me on Zyva', url: d.link }).catch(() => {}) : copy());
  const steps = [['1', 'Share your link', 'Send it to friends or post it anywhere.'], ['2', 'They join Zyva', 'They show up here as soon as they sign up.'], ['3', 'They trade, you earn', `You earn ${d.earnings.ratePct}% of the fee on each of their trades.`]];
  return (
    <div className="space-y-4">
      <div><h1 className="text-2xl font-bold">Invite friends</h1><p className="text-sm text-muted">Earn {d.earnings.ratePct}% of the fees Zyva makes when your friends trade, for {d.earnings.months} months after they join.</p></div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-4">
          <section className="card-hero space-y-4 p-6">
            <p className="text-sm text-white/75">Your invite link</p>
            <div className="flex flex-wrap gap-2"><input readOnly className="input min-w-0 basis-full !bg-black/25 sm:basis-0 sm:flex-1" value={d.link} onFocus={(e) => e.target.select()} aria-label="Invite link" />
              <button className="btn-primary" onClick={copy}>{copied ? 'Copied ✓' : 'Copy link'}</button><button className="btn-ghost" onClick={share}>Share</button></div>
            <p className="text-xs text-white/60">Your code: <b className="num text-white">{d.code}</b></p>
          </section>
          <div className="grid grid-cols-2 gap-3">
            <div className="card p-4"><p className="text-xs text-muted">Earned, waiting to be paid</p><p className="num mt-1 text-3xl font-bold">{fmtUsd(d.earnings.pending)}</p></div>
            <div className="card p-4"><p className="text-xs text-muted">Paid to your wallet</p><p className="num mt-1 text-3xl font-bold">{fmtUsd(d.earnings.paid)}</p></div>
          </div>
          <p className="-mt-2 text-xs text-muted">Earnings are paid out by the Zyva team in USDC to your Zyva wallet, in batches. You will get a notification when one is sent.</p>
          <div className="grid grid-cols-3 gap-3">
            {[['Friends joined', d.invited], ['Made a trade', d.traded], ['Conversion', d.invited ? `${Math.round((d.traded / d.invited) * 100)}%` : '—']].map(([k, v]) => <div key={String(k)} className="card p-4"><p className="text-xs text-muted">{k}</p><p className="num mt-1 text-3xl font-bold">{v}</p></div>)}
          </div>
          <section className="card p-5"><h2 className="mb-4 font-semibold">How it works</h2>
            <ol className="grid gap-4 sm:grid-cols-3">{steps.map(([n, t, b]) => <li key={n} className="flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand/15 text-sm font-bold text-brand">{n}</span><span><span className="block text-sm font-semibold">{t}</span><span className="block text-xs text-muted">{b}</span></span></li>)}</ol></section>
        </div>
        <section className="card p-5 lg:self-start">
          <h2 className="mb-3 font-semibold">Recent sign-ups</h2>
          {d.recent.length === 0 ? <p className="text-sm text-muted">No one has joined with your link yet. Share it to get started.</p> :
            <div className="divide-y divide-white/[.06] text-sm">{d.recent.map((r: any) => <div key={r.handle} className="flex items-center justify-between py-3"><span className="flex items-center gap-3"><Avatar handle={String(r.handle)} size={40} /><span className="font-semibold">@{r.handle}</span></span><span className="text-xs text-muted">{timeAgo(r.created_at)} ago</span></div>)}</div>}
        </section>
      </div>
    </div>
  );
}
