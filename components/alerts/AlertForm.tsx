'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { ErrorNote } from '@/components/ui/bits';

const TYPES = [
  ['price_above', 'Price rises above', '$'], ['price_below', 'Price falls below', '$'], ['pct_move', 'Moves by', '%'],
  ['mcap_above', 'Market cap above', '$'], ['mcap_below', 'Market cap below', '$'],
] as const;

/** Create a price / % move / market cap alert for one token. */
export function AlertForm({ mint, onDone }: { mint: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<(typeof TYPES)[number][0]>('price_above');
  const [target, setTarget] = useState('');
  const [windowMin, setWindowMin] = useState(60);
  const unit = TYPES.find((t) => t[0] === kind)![2];
  const m = useMutation({
    mutationFn: () => api('/alerts', { method: 'POST', body: JSON.stringify({ mint, kind, target: Number(target), ...(kind === 'pct_move' ? { windowMin } : {}) }) }),
    onSuccess: () => { setTarget(''); qc.invalidateQueries({ queryKey: ['alerts'] }); onDone?.(); },
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(); }} className="space-y-3 rounded-2xl bg-white/[.05] p-4">
      <select value={kind} onChange={(e) => setKind(e.target.value as any)} className="input w-full" aria-label="Alert type">
        {TYPES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input value={target} onChange={(e) => setTarget(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder={unit === '%' ? 'e.g. 10' : 'e.g. 0.0025'} className="input w-full pr-8" aria-label="Target" />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">{unit}</span>
        </div>
        {kind === 'pct_move' && (
          <select value={windowMin} onChange={(e) => setWindowMin(Number(e.target.value))} className="input" aria-label="Window">
            <option value={5}>in 5 min</option><option value={60}>in 1 hour</option><option value={1440}>in 24 hours</option>
          </select>
        )}
      </div>
      <ErrorNote error={m.error} />
      <button className="btn-primary w-full" disabled={!Number(target) || m.isPending}>{m.isPending ? 'Saving…' : 'Set alert'}</button>
      <p className="text-center text-[11px] text-muted">You will get a notification once, then the alert is done. Alerts last 90 days.</p>
    </form>
  );
}
