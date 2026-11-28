'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/client/api';
import { PinInput } from '@/components/ui/PinInput';
import { Spinner } from '@/components/ui/bits';

type Pending = { resolve: () => void; reject: (e: Error) => void };
let open: ((p: Pending) => void) | null = null;

/** Ask for the transaction PIN. Resolves once the server accepts it; rejects if the user cancels. Used by the step-up check before money moves. */
export function requestPin(): Promise<void> {
  return new Promise((resolve, reject) => { if (!open) return reject(new Error('Could not ask for your PIN. Reload the page and try again.')); open({ resolve, reject }); });
}

/** Mounted once in the app shell. */
export function PinPromptHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { open = (p) => { setPin(''); setErr(null); setPending(p); }; return () => { open = null; }; }, []);
  if (!pending) return null;

  const close = (cancel: boolean) => { if (cancel) pending.reject(new Error('PIN entry cancelled')); setPending(null); };
  const submit = async (v: string) => {
    setBusy(true); setErr(null);
    try { await api('/pin/verify', { method: 'POST', body: JSON.stringify({ pin: v }) }); pending.resolve(); setPending(null); }
    catch (e) { setErr((e as Error).message); setPin(''); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[130] flex items-end justify-center bg-black/85 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:items-center" role="dialog" aria-modal="true" aria-label="Enter your PIN">
      <div className="card w-full max-w-sm space-y-5 !bg-[#0b1024] p-6 text-center shadow-2xl">
        <div><h2 className="text-lg font-bold">Enter your PIN</h2><p className="mt-1 text-sm text-muted">Your 4-digit transaction PIN keeps your money safe.</p></div>
        <PinInput value={pin} onChange={setPin} onComplete={submit} autoFocus disabled={busy} invalid={!!err} label="Your 4-digit PIN" />
        {busy && <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted"><Spinner /> Checking…</p>}
        {err && <p role="alert" className="rounded-xl border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">{err}</p>}
        <div className="flex gap-2"><button className="btn-ghost flex-1" onClick={() => close(true)}>Cancel</button></div>
        <p className="text-[11px] text-muted">Forgot it? Cancel, then reset it in Settings.</p>
      </div>
    </div>
  );
}
