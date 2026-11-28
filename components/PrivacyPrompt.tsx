'use client';
import { useState } from 'react';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { ErrorNote } from '@/components/ui/bits';

const OPTS = [
  { v: 'public', t: 'Public', d: 'Anyone can see your profile, PnL and trades. Appear in feeds.' },
  { v: 'followers', t: 'Followers only', d: 'Only people who follow you can see your profile and trades.' },
  { v: 'private', t: 'Private', d: 'Completely hidden. You won’t appear anywhere.' },
] as const;

/** Onboarding: privacy has no silent default — the user is asked once. */
export function PrivacyPrompt() {
  const { me, refreshMe } = useAuth();
  const [pick, setPick] = useState<(typeof OPTS)[number]['v']>('public');
  const [err, setErr] = useState<unknown>(null);
  if (!me || me.privacy_set) return null;
  const save = async () => {
    try { await api('/me', { method: 'PATCH', body: JSON.stringify({ privacyMode: pick }) }); await refreshMe(); } catch (e) { setErr(e); }
  };
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center overflow-y-auto bg-black/85 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:items-center" role="dialog" aria-modal="true" aria-label="Choose your privacy">
      <div className="card my-auto w-full max-w-md space-y-4 !bg-[#0b1024] p-6 shadow-2xl">
        <h2 className="text-lg font-bold">Who can see your trading?</h2>
        <p className="text-sm text-muted">Pick now — you can change it any time in Settings. Switching to Private hides your history immediately.</p>
        <div className="space-y-2">
          {OPTS.map((o) => (
            <button key={o.v} onClick={() => setPick(o.v)} className={`w-full rounded-xl border p-3 text-left ${pick === o.v ? 'border-brand bg-brand/10' : 'border-line bg-panel2'}`}>
              <p className="font-semibold">{o.t}</p><p className="text-xs text-muted">{o.d}</p>
            </button>
          ))}
        </div>
        <ErrorNote error={err} />
        <button className="btn-primary w-full" onClick={save}>Continue</button>
      </div>
    </div>
  );
}
