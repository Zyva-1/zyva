'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import { timeAgo } from '@/lib/client/format';
import { TradingSetup } from '@/components/TradingSetup';
import Link from 'next/link';
import { ExportKeyCard } from '@/components/ExportKeyCard';
import { TransactionPin } from '@/components/TransactionPin';
import { NotificationPrefs } from '@/components/NotificationPrefs';

export default function Settings() {
  const { me, refreshMe, signOut } = useAuth();
  const qc = useQueryClient();
  const [f, setF] = useState({ handle: '', bio: '', privacyMode: 'public', tradeDelaySec: 0 });
  useEffect(() => { if (me) setF({ handle: me.handle, bio: me.bio ?? '', privacyMode: me.privacy_mode, tradeDelaySec: me.trade_delay_s }); }, [me]);
  const save = useMutation({ mutationFn: () => api('/me', { method: 'PATCH', body: JSON.stringify(f) }), onSuccess: () => refreshMe() });
  const notif = useQuery({ queryKey: ['notifications-full'], queryFn: () => api<{ items: any[] }>('/notifications') });
  const read = useMutation({ mutationFn: () => api('/notifications', { method: 'POST' }), onSuccess: () => { qc.invalidateQueries({ queryKey: ['notifications'] }); qc.invalidateQueries({ queryKey: ['notifications-full'] }); } });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Settings</h1>
      <div className="grid items-start gap-5 lg:grid-cols-2">
      <div className="space-y-5">
      <TradingSetup />
      <form className="card space-y-4 p-5" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2 className="font-semibold">Profile & privacy</h2>
        <div><label className="label" htmlFor="h">Handle</label><input id="h" className="input" value={f.handle} onChange={(e) => setF({ ...f, handle: e.target.value.toLowerCase() })} pattern="[a-z0-9_]{3,20}" /></div>
        <div><label className="label" htmlFor="e">Email</label><input id="e" className="input opacity-70" value={me?.email ?? 'No email on this account'} readOnly aria-readonly /><p className="mt-1 text-xs text-muted">The email you signed in with. It is never shown to other users.</p></div>
        <div><label className="label" htmlFor="b">Bio</label><input id="b" className="input" maxLength={160} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></div>
        <div><label className="label" htmlFor="p">Who can see my trading</label>
          <select id="p" className="input" value={f.privacyMode} onChange={(e) => setF({ ...f, privacyMode: e.target.value })}>
            <option value="public">Public</option><option value="followers">Followers only</option><option value="private">Private (hidden)</option></select></div>
        <div><label className="label" htmlFor="d">Trade delay (seconds before others see my trades)</label>
          <select id="d" className="input" value={f.tradeDelaySec} onChange={(e) => setF({ ...f, tradeDelaySec: Number(e.target.value) })}>
            <option value={0}>None</option><option value={60}>1 minute</option><option value={300}>5 minutes</option><option value={900}>15 minutes</option></select>
          <p className="mt-1 text-xs text-muted">Protects you from being front-run by followers. Your wallet address is never shown.</p></div>
        <ErrorNote error={save.error} />
        <button className="btn-primary" disabled={save.isPending}>{save.isPending ? <Spinner /> : save.isSuccess ? 'Saved ✓' : 'Save'}</button>
      </form>
      </div>
      <div className="space-y-5">
      <TransactionPin />
      <NotificationPrefs />
      <section className="card divide-y divide-line text-sm">
        <Link href="/watchlist" className="flex justify-between px-5 py-3 hover:bg-panel2">Watchlist <span className="text-muted">→</span></Link>
        <Link href="/rewards" className="flex justify-between px-5 py-3 hover:bg-panel2">Invite friends <span className="text-muted">→</span></Link>
      </section>
      <section className="card p-5">
        <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Recent activity</h2><button className="text-xs text-brand" onClick={() => read.mutate()}>Mark all read</button></div>
        {notif.data?.items.length ? <ul className="divide-y divide-line text-sm">{notif.data.items.map((n) => <li key={n.id} className="flex justify-between py-2"><span className={n.read_at ? 'text-muted' : ''}>{n.title} — {n.body}</span><span className="text-xs text-muted">{timeAgo(n.created_at)}</span></li>)}</ul> : <p className="text-sm text-muted">Nothing yet.</p>}
      </section>
      <section className="card divide-y divide-line text-sm">
        <Link href="/support" className="flex justify-between px-5 py-3 hover:bg-panel2">Support <span className="text-muted">→</span></Link>
        <Link href="/terms" className="flex justify-between px-5 py-3 hover:bg-panel2">Terms of service <span className="text-muted">→</span></Link>
        <Link href="/privacy" className="flex justify-between px-5 py-3 hover:bg-panel2">Privacy policy <span className="text-muted">→</span></Link>
      </section>
      <ExportKeyCard />
      <button className="btn-ghost w-full" onClick={signOut}>Sign out</button>
      </div>
      </div>
    </div>
  );
}
