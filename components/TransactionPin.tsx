'use client';
import { useState } from 'react';
import { useSignMessage, useWallets } from '@privy-io/react-auth/solana';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { PinInput } from '@/components/ui/PinInput';
import { ErrorNote } from '@/components/ui/bits';

type Mode = 'idle' | 'change' | 'reset';

/** Settings: change the transaction PIN, or reset it if it was forgotten (resetting needs a wallet confirmation, so nobody else can do it). */
export function TransactionPin() {
  const { me } = useAuth();
  const { wallets } = useWallets();
  const { signMessage } = useSignMessage();
  const [mode, setMode] = useState<Mode>('idle');
  const [cur, setCur] = useState(''); const [a, setA] = useState(''); const [b, setB] = useState('');
  const [err, setErr] = useState<unknown>(null); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false);
  const reset = (m: Mode) => { setMode(m); setCur(''); setA(''); setB(''); setErr(null); setOk(false); };

  const submit = async () => {
    setErr(null);
    if (a !== b) { setErr(new Error('The two new PINs do not match.')); return; }
    setBusy(true);
    try {
      if (mode === 'change') {
        await api('/pin', { method: 'PUT', body: JSON.stringify({ current: cur, next: a }) });
      } else {
        const wallet = wallets.find((w) => w.address === me?.wallet_address);
        if (!wallet) throw new Error('Wallet not ready');
        const { nonce, message } = await api<{ nonce: string; message: string }>('/auth/step-up');
        const { signature } = await signMessage({ message: new TextEncoder().encode(message), wallet });
        await api('/pin/reset', { method: 'POST', body: JSON.stringify({ nonce, signature: btoa(String.fromCharCode(...signature)), pin: a }) });
      }
      reset('idle'); setOk(true);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };

  return (
    <section className="card space-y-3 p-5" aria-label="Transaction PIN">
      <div className="flex items-center justify-between gap-3">
        <div><h2 className="font-semibold">Transaction PIN</h2><p className="text-xs text-muted">The 4-digit code you enter before sending money out.</p></div>
        <span className="rounded-full bg-up/15 px-2 py-0.5 text-xs text-up">On</span>
      </div>
      {ok && <p role="status" className="rounded-xl border border-up/40 bg-up/10 px-3 py-2 text-sm text-up">Your PIN was updated.</p>}
      {mode === 'idle' ? (
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost" onClick={() => reset('change')}>Change PIN</button>
          <button className="btn-ghost" onClick={() => reset('reset')}>Forgot PIN</button>
        </div>
      ) : (
        <div className="space-y-4">
          {mode === 'change' && <div><p className="mb-2 text-center text-xs text-muted">Current PIN</p><PinInput value={cur} onChange={setCur} label="Current PIN" autoFocus /></div>}
          {mode === 'reset' && <p className="text-xs text-muted">You’ll be asked to confirm with your wallet, so only you can reset it.</p>}
          <div><p className="mb-2 text-center text-xs text-muted">New PIN</p><PinInput value={a} onChange={setA} label="New PIN" autoFocus={mode === 'reset'} /></div>
          <div><p className="mb-2 text-center text-xs text-muted">Repeat new PIN</p><PinInput value={b} onChange={setB} label="Repeat new PIN" /></div>
          <ErrorNote error={err} />
          <div className="flex gap-2">
            <button className="btn-primary flex-1" disabled={busy || a.length < 4 || b.length < 4 || (mode === 'change' && cur.length < 4)} onClick={submit}>{busy ? 'Saving…' : mode === 'change' ? 'Change PIN' : 'Reset PIN'}</button>
            <button className="btn-ghost" onClick={() => reset('idle')}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
