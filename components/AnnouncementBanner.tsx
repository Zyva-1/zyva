'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';

const TONE: Record<string, string> = { info: 'bg-brand/15 text-white', warning: 'bg-yellow-500/15 text-yellow-300', critical: 'bg-down/20 text-down' };
export function AnnouncementBanner() {
  const q = useQuery({ queryKey: ['announcements'], queryFn: () => api<{ items: { id: number; message: string; level: string }[] }>('/announcements'), refetchInterval: 60_000 });
  if (!q.data?.items.length) return null;
  return <div role="status">{q.data.items.map((a) => <p key={a.id} className={`px-4 py-2 text-center text-sm ${TONE[a.level] ?? TONE.info}`}>{a.message}</p>)}</div>;
}
