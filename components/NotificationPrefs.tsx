'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { ErrorNote } from '@/components/ui/bits';
import { disablePush as offPush, enablePush as onPush, pushState as getPush, type PushState } from '@/lib/client/push';

const ROWS: [string, string, string][] = [
  ['trade_fills', 'My trades', 'Fills, failures and PnL on my orders'],
  ['money_moves', 'Deposits & withdrawals', 'When money arrives or leaves my wallet'],
  ['new_followers', 'New followers & invites', 'When someone follows me or joins with my link'],
  ['followed_trades', 'Traders I follow', 'When a followed trader makes a notable trade'],
  ['smart_money', 'Smart money', 'When several trusted wallets buy the same token (max 5 a day)'],
  ['email_enabled', 'Email alerts', 'Followed traders\' buys (max one per trader per 5 min), deposits, withdrawals, failed trades'],
];

export function NotificationPrefs() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notif-prefs'], queryFn: () => api<{ prefs: Record<string, boolean> }>('/notifications/prefs') });
  const [p, setP] = useState<Record<string, boolean> | null>(null);
  const [pushState, setPushState] = useState<PushState>('off');
  const [pushErr, setPushErr] = useState('');
  useEffect(() => { if (q.data) setP(q.data.prefs); }, [q.data]);
  useEffect(() => { getPush().then(setPushState); }, []);
  const save = useMutation({ mutationFn: (next: Record<string, boolean>) => api('/notifications/prefs', { method: 'PUT', body: JSON.stringify(next) }), onSuccess: () => qc.invalidateQueries({ queryKey: ['notif-prefs'] }) });
  const set = (k: string, v: boolean) => { const next = { ...p!, [k]: v }; setP(next); save.mutate(next); };

  const enablePush = async () => { setPushErr(''); try { setPushState(await onPush()); } catch (e: any) { setPushErr(e?.message ?? 'Could not enable push'); } };
  const disablePush = async () => { await offPush(); setPushState('off'); };

  if (!p) return null;
  return (
    <section className="card space-y-3 p-5">
      <h2 className="font-semibold">Notification settings</h2>
      <div className="flex items-center justify-between gap-3 text-sm">
        <div><p className="font-medium">Push notifications</p><p className="text-xs text-muted">{pushState === 'unsupported' ? 'Not available in this browser or not configured.' : pushState === 'needs-install' ? 'On iPhone: tap Share, then Add to Home Screen, and open Zyva from there first.' : pushState === 'blocked' ? 'Blocked in your browser settings.' : 'Get alerts even when Zyva is closed.'}</p></div>
        {pushState === 'off' && <button className="btn-primary" onClick={enablePush}>Enable</button>}
        {pushState === 'on' && <button className="btn-ghost" onClick={disablePush}>Turn off</button>}
      </div>
      {pushErr && <ErrorNote error={new Error(pushErr)} />}
      {ROWS.map(([k, label, hint]) => (
        <label key={k} className="flex cursor-pointer items-center justify-between gap-3 text-sm">
          <span><span className="block font-medium">{label}</span><span className="text-xs text-muted">{hint}</span></span>
          <input type="checkbox" className="h-5 w-5 accent-[#a3b5ff]" checked={!!p[k]} onChange={(e) => set(k, e.target.checked)} />
        </label>))}
      <ErrorNote error={save.error} />
    </section>
  );
}
