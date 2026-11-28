'use client';
import { Icon } from '@/components/ui/Icon';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { timeAgo } from '@/lib/client/format';

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: any[]; unread: number }>('/notifications'), refetchInterval: 60_000 });
  const read = useMutation({ mutationFn: () => api('/notifications', { method: 'POST' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const toggle = () => setOpen(!open);
  const box = useRef<HTMLDivElement>(null);
  // Close on any click/tap outside, or Escape. Listens on the document, so it works whatever the page layers look like.
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button onClick={toggle} aria-label="Notifications" aria-expanded={open} className="relative rounded-xl border border-line bg-panel px-3 py-2 text-sm">
        <Icon name="bell" size={20} />{!!q.data?.unread && <span className="absolute -right-1 -top-1 rounded-full bg-brand px-1.5 text-[10px] font-bold">{q.data.unread > 9 ? '9+' : q.data.unread}</span>}
      </button>
      {open && (
        <>
          <button aria-label="Close" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div className="fixed right-3 top-[72px] z-50 max-h-[70vh] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl md:absolute md:right-0 md:top-auto md:mt-2 md:max-h-96 md:w-96 border border-line shadow-2xl shadow-black/60" style={{ backgroundColor: '#0a0f30' }}>
            <div className="sticky top-0 flex items-center justify-between border-b border-line px-4 py-2.5" style={{ backgroundColor: '#0a0f30' }}>
              <span className="text-sm font-semibold">Notifications</span>
              <button onClick={() => read.mutate()} disabled={!q.data?.unread || read.isPending} className="text-xs font-semibold text-brand disabled:text-muted">Mark all as read</button>
            </div>
            {q.data?.items.length ? q.data.items.slice(0, 20).map((n) => (
              <Link key={n.id} href={n.url} onClick={() => setOpen(false)} className={`block border-b border-line px-4 py-3 text-sm last:border-0 hover:bg-panel2 ${n.read_at ? 'opacity-60' : ''}`}>
                <p className="font-medium">{!n.read_at && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-brand" />}{n.title}</p><p className="text-xs text-muted">{n.body} · {timeAgo(n.created_at)} ago</p>
              </Link>)) : <p className="p-4 text-sm text-muted">You're all caught up.</p>}
            <Link href="/notifications" onClick={() => setOpen(false)} className="block px-4 py-2 text-center text-xs text-brand">See all notifications</Link>
          </div>
        </>)}
    </div>
  );
}
