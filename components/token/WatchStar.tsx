'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';

export function WatchStar({ mint }: { mint: string }) {
  const { me } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['watchlist'], queryFn: () => api<{ items: { mint: string }[] }>('/watchlist'), enabled: !!me });
  const on = !!list.data?.items.some((i) => i.mint === mint);
  const m = useMutation({
    mutationFn: () => on ? api(`/watchlist?mint=${mint}`, { method: 'DELETE' }) : api('/watchlist', { method: 'POST', body: JSON.stringify({ mint }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['watchlist'] }),
  });
  if (!me) return null;
  return <button className="btn-ghost" onClick={() => m.mutate()} disabled={m.isPending} aria-pressed={on}>{on ? '★ Watching' : '☆ Watch'}</button>;
}
