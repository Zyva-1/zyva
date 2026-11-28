'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { Empty, ErrorNote, Skeleton } from '@/components/ui/bits';
import { OrderRow, type LimitItem } from '@/components/trade/OpenOrders';

/** All limit orders: waiting ones (cancel them here) and the history of filled / failed / cancelled / expired. */
export default function OrdersPage() {
  const [tab, setTab] = useState<'open' | 'history'>('open');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['limit-orders', tab, 'all'], queryFn: () => api<{ items: LimitItem[] }>(`/limit-orders?scope=${tab}`), refetchInterval: 10_000 });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/limit-orders/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['limit-orders'] }) });
  const items = q.data?.items ?? [];
  return (
    <div className="mx-auto max-w-md space-y-4 lg:max-w-2xl">
      <h1 className="text-2xl font-bold">Orders</h1>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/[.05] p-1 text-sm font-semibold" role="tablist">
        {(['open', 'history'] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-xl py-2 capitalize ${tab === k ? 'bg-white/15 text-white' : 'text-muted'}`}>{k === 'open' ? 'Open' : 'History'}</button>)}
      </div>
      <ErrorNote error={cancel.error} />
      {q.isLoading ? <Skeleton className="h-40 rounded-3xl" /> : items.length === 0
        ? <Empty title={tab === 'open' ? 'No open orders' : 'No past orders yet'} hint="Set a limit buy, take profit or stop loss from any token's swap screen: switch Market to Limit." href="/trade" cta="Open swap" />
        : <ul className="space-y-2">{items.map((it) => <OrderRow key={it.id} it={it} showToken cancelling={cancel.isPending} onCancel={tab === 'open' ? () => cancel.mutate(it.id) : undefined} />)}</ul>}
    </div>
  );
}
