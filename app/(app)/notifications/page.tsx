'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { timeAgo } from '@/lib/client/format';
import { Empty, ErrorNote, Skeleton } from '@/components/ui/bits';

export default function Notifications() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: any[]; unread: number }>('/notifications'), refetchInterval: 15_000 });
  const readAll = useMutation({ mutationFn: () => api('/notifications', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const items = q.data?.items ?? [];
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Notifications</h1>
        <div className="flex gap-2">
          {!!q.data?.unread && <button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => readAll.mutate()}>Mark all read</button>}
          <Link href="/settings" className="btn-ghost !px-3 !py-1.5 text-xs">Settings</Link>
        </div>
      </div>
      <ErrorNote error={q.error} />
      {q.isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}
      {!q.isLoading && items.length === 0 && <Empty title="No notifications yet" hint="Deposits, trade results, and buys by traders you follow show up here." />}
      <ul className="space-y-2">
        {items.map((n) => (
          <li key={n.id}>
            <Link href={n.url} className={`card block p-3 text-sm hover:bg-panel2 ${n.read_at ? 'opacity-70' : ''}`}>
              <p className="font-medium">{!n.read_at && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand" />}{n.title}</p>
              <p className="text-xs text-muted">{n.body} · {timeAgo(n.created_at)} ago</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
