'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useExportWallet } from '@privy-io/react-auth/solana';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { useStepUp } from '@/components/wallet/useStepUp';
import { ErrorNote } from '@/components/ui/bits';

type State = { phase: 'none' | 'waiting' | 'ready'; id: string | null; readyAt: string | null; expiresAt: string | null };

/** Export the wallet's private key. Step-up (PIN + wallet check), then Privy's one-time window. Set KEY_EXPORT_HOLD_HOURS to add a waiting period. Privy shows the key; Zyva never sees it. */
export function ExportKeyCard() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const stepUp = useStepUp();
  const { exportWallet } = useExportWallet();
  const [err, setErr] = useState<unknown>(null);
  const st = useQuery({ queryKey: ['export-key'], queryFn: () => api<State>('/wallet/export-key'), refetchInterval: 60_000 });
  const done = () => qc.invalidateQueries({ queryKey: ['export-key'] });
  const start = useMutation({
    mutationFn: async () => {
      setErr(null); await stepUp();
      const r = await api<State>('/wallet/export-key', { method: 'POST' });
      // no waiting period: open Privy's key window right away (the PIN and wallet check above still count)
      if (r.phase === 'ready' && r.id) { await api(`/wallet/export-key/${r.id}/claim`, { method: 'POST' }); await exportWallet({ address: me!.wallet_address as string }); }
    },
    onSuccess: done, onError: (e) => { setErr(e); done(); },
  });
  const cancel = useMutation({ mutationFn: () => api(`/wallet/export-key/${st.data!.id}`, { method: 'DELETE' }), onSuccess: done, onError: setErr });
  const reveal = useMutation({
    mutationFn: async () => { setErr(null); await stepUp(); await api(`/wallet/export-key/${st.data!.id}/claim`, { method: 'POST' }); await exportWallet({ address: me!.wallet_address as string }); },
    onSuccess: done, onError: setErr,
  });
  const d = st.data;
  return (
    <div className="card space-y-3 p-5">
      <h2 className="font-semibold">Export private key</h2>
      <p className="text-xs text-muted">Anyone with your key controls your funds. You will be asked for your PIN first. Never share the key with anyone, including us.</p>
      {d?.phase === 'waiting' && <p className="text-sm">Ready on <b>{new Date(d.readyAt!).toLocaleString()}</b>. Not you? Cancel it.</p>}
      {d?.phase === 'ready' && <p className="text-sm">Ready now. Open it before <b>{new Date(d.expiresAt!).toLocaleString()}</b>. It can be opened once.</p>}
      <ErrorNote error={err} />
      <div className="flex gap-2">
        {(!d || d.phase === 'none') && <button className="btn-ghost" disabled={start.isPending} onClick={() => start.mutate()}>Show my private key</button>}
        {d?.phase === 'ready' && <button className="btn-primary" disabled={reveal.isPending} onClick={() => reveal.mutate()}>Show my key</button>}
        {d && d.phase !== 'none' && <button className="btn-ghost" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancel request</button>}
      </div>
    </div>
  );
}
