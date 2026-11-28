'use client';
import { Logo } from '@/components/Logo';
import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { DEMO } from '@/lib/client/demo';
import { usePrivy } from '@privy-io/react-auth';
import { useAuth } from '@/lib/client/auth';
import { Spinner } from '@/components/ui/bits';

function Login() {
  const router = useRouter();
  const { ready, authenticated, login } = DEMO ? { ready: true, authenticated: false, login: () => router.push('/home') } : usePrivy(); // eslint-disable-line react-hooks/rules-of-hooks
  const { me, loading, error, signOut } = useAuth();
  const sp = useSearchParams();
  const next = sp.get('next') ?? '/home';
  useEffect(() => { const r = sp.get('ref'); if (r) { try { sessionStorage.setItem('zyva_ref', r); } catch {} } }, [sp]);
  useEffect(() => { if (me) router.replace(next.startsWith('/') ? next : '/home'); }, [me, next, router]);

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl items-center justify-center gap-16 p-4">
      <div className="hidden max-w-lg lg:block">
        <Logo height={56} />
        <h2 className="mt-8 text-5xl font-extrabold leading-tight tracking-tight">Trade Solana tokens with people worth following.</h2>
        <p className="mt-4 text-lg text-muted">Fast swaps, honest fees, and a feed of traders with verified results.</p>
      </div>
      <div className="card w-full max-w-sm p-8 text-center">
        <h1 className="lg:hidden"><Logo height={72} className="mx-auto" /></h1><h1 className="hidden text-2xl font-bold lg:block">Welcome to Zyva</h1>
        <p className="mt-2 text-sm text-muted">Trade Solana tokens in one tap. Follow traders with verified PnL.</p>
        <ul className="mt-6 space-y-2 text-left text-sm text-slate-300">
          <li>✓ Non-custodial wallet created for you — we never hold your keys</li>
          <li>✓ Low, tiered fees, shown before every trade</li>
          <li>✓ Real PnL from real on-chain fills</li>
        </ul>
        <button className="btn-primary mt-8 w-full" disabled={!ready || loading || authenticated} onClick={() => login()}>
          {!ready || loading || (authenticated && !error) ? <Spinner /> : DEMO ? 'Enter demo' : 'Continue with email or Google'}
        </button>
        {authenticated && !me && !loading && !error && <p className="mt-4 text-xs text-muted">Setting up your wallet…</p>}
        {authenticated && !me && !loading && error && (
          <div className="mt-4 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-left text-xs text-red-200">
            <p className="font-semibold">Signed in, but Zyva could not finish setting up your account.</p>
            <p className="mt-1 break-words opacity-80">{error}</p>
            <button className="btn-ghost mt-3 w-full !py-2 text-sm" onClick={() => signOut()}>Sign out and try again</button>
          </div>)}
        <p className="mt-4 text-xs text-muted">By continuing you agree to the <a className="underline" href="/terms">Terms</a> and <a className="underline" href="/privacy">Privacy Policy</a>.</p>
        <p className="mt-4 text-xs text-muted">Crypto trading is risky. You can lose all of your funds. Not financial advice.</p>
      </div>
    </main>
  );
}
export default function LoginPage() { return <Suspense><Login /></Suspense>; }
