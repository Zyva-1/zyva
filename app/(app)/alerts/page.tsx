'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPrice } from '@/lib/client/format';
import { Empty, ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';

const LABEL: Record<string, string> = { price_above: 'Price above', price_below: 'Price below', pct_move: 'Moves by', mcap_above: 'Market cap above', mcap_below: 'Market cap below' };
const STATUS: Record<string, string> = { triggered: 'Fired', cancelled: 'Deleted', expired: 'Expired' };
const money = (n: number) => `$${Number(n).toLocaleString('en', { maximumSignificantDigits: 6 })}`;

export default function AlertsPage() {
  const [tab, setTab] = useState<'open' | 'history'>('open');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['alerts', tab], queryFn: () => api<{ items: any[] }>(`/alerts?scope=${tab}`), refetchInterval: 15_000 });
  const del = useMutation({ mutationFn: (id: string) => api(`/alerts/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts'] }) });
  const items = q.data?.items ?? [];
  return (
    <div className="mx-auto max-w-md space-y-4 lg:max-w-2xl">
      <h1 className="text-2xl font-bold">Alerts</h1>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/[.05] p-1 text-sm font-semibold" role="tablist">
        {(['open', 'history'] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-xl py-2 ${tab === k ? 'bg-white/15 text-white' : 'text-muted'}`}>{k === 'open' ? 'Active' : 'History'}</button>)}
      </div>
      <ErrorNote error={del.error} />
      {q.isLoading ? <Skeleton className="h-40 rounded-3xl" /> : items.length === 0
        ? <Empty title={tab === 'open' ? 'No active alerts' : 'No past alerts yet'} hint="Open any token and tap 🔔 Alert to get notified on a price, a % move or a market cap." href="/trending" cta="Find tokens" />
        : <ul className="space-y-2">{items.map((a) => (
          <li key={a.id} className="flex items-center gap-3 rounded-2xl bg-white/[.05] p-3">
            <Link href={`/trade/${a.mint}`}><TokenAvatar src={a.logo_url} symbol={a.symbol} size={36} /></Link>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{a.symbol} · {LABEL[a.kind]} {a.kind === 'pct_move' ? `${a.target}% in ${a.window_min === 5 ? '5 min' : a.window_min === 60 ? '1 hour' : '24 hours'}` : money(a.target)}</p>
              <p className="truncate text-xs text-muted">{a.kind.startsWith('mcap') ? (a.currentMarketCap ? `Now ${money(a.currentMarketCap)}` : '') : a.currentPriceUsd ? `Now ${fmtPrice(a.currentPriceUsd)}` : ''}</p>
            </div>
            {tab === 'open' ? <button onClick={() => del.mutate(a.id)} disabled={del.isPending} className="text-xs text-muted underline hover:text-white">Delete</button> : <span className="text-xs text-muted">{STATUS[a.status] ?? a.status}</span>}
          </li>))}</ul>}
    </div>
  );
}
