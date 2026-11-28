'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';

export function FollowButton({ handle, following }: { handle: string; following: boolean }) {
  const { me } = useAuth();
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: () => following ? api(`/follows/${handle}`, { method: 'DELETE' }) : api('/follows', { method: 'POST', body: JSON.stringify({ handle }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['trader', handle] }); qc.invalidateQueries({ queryKey: ['feed'] }); },
  });
  if (!me) return <Link href={`/login?next=/u/${handle}`} className="btn-primary">Sign in to follow</Link>;
  return <button className={following ? 'btn-ghost' : 'btn-primary'} onClick={() => m.mutate()} disabled={m.isPending}>{following ? 'Following ✓' : 'Follow'}</button>;
}
