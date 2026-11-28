'use client';
import { useState } from 'react';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { PinInput } from '@/components/ui/PinInput';
import { Spinner } from '@/components/ui/bits';

/** Onboarding, right after the privacy choice: every account creates a 4-digit transaction PIN. It is asked before any money leaves the account. */
export function PinSetup() {
  const { me, refreshMe } = useAuth();
  const [first, setFirst] = useState('');
  const [again, setAgain] = useState('');
  const [step, setStep] = useState<'create' | 'confirm'>('create');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!me || !me.privacy_set || me.pin_set) return null;

  const next = (v: string) => { setErr(null); setStep('confirm'); setAgain(''); setFirst(v); };
  const confirm = async (v: string) => {
    if (v !== first) { setErr('The two PINs did not match. Start again.'); setFirst(''); setAgain(''); setStep('create'); return; }
    setBusy(true);
    try { await api('/pin', { method: 'POST', body: JSON.stringify({ pin: v }) }); await refreshMe(); }
    catch (e) { setErr((e as Error).message); setFirst(''); setAgain(''); setStep('create'); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center overflow-y-auto bg-black/85 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:items-center" role="dialog" aria-modal="true" aria-label="Create your PIN">
      <div className="card my-auto w-full max-w-md space-y-5 !bg-[#0b1024] p-6 text-center shadow-2xl">
        <div>
          <h2 className="text-lg font-bold">{step === 'create' ? 'Create your transaction PIN' : 'Confirm your PIN'}</h2>
          <p className="mt-1 text-sm text-muted">
            {step === 'create'
              ? 'You’ll enter this 4-digit code every time you send money out of Zyva. Never share it with anyone, including us.'
              : 'Enter the same 4 digits again.'}
          </p>
        </div>
        {step === 'create'
          ? <PinInput key="a" value={first} onChange={setFirst} onComplete={next} autoFocus label="Choose a 4-digit PIN" invalid={!!err} />
          : <PinInput key="b" value={again} onChange={setAgain} onComplete={confirm} autoFocus disabled={busy} label="Confirm your 4-digit PIN" invalid={!!err} />}
        {busy && <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted"><Spinner /> Saving your PIN… this can take a few seconds the first time.</p>}
        {err && <p role="alert" className="rounded-xl border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">{err}</p>}
        {step === 'confirm' && <button className="btn-ghost w-full" disabled={busy} onClick={() => { setStep('create'); setFirst(''); setAgain(''); setErr(null); }}>Back</button>}
        <p className="text-[11px] text-muted">Avoid easy ones like 1234 or 0000. You can change it any time in Settings.</p>
      </div>
    </div>
  );
}
