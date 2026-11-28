'use client';
import Link from 'next/link';

/** Last-resort error screen: something unexpected broke while rendering. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-sm p-8 text-center" role="alert">
        <p className="text-5xl font-extrabold text-down">!</p>
        <h1 className="mt-2 text-lg font-bold">Something went wrong</h1>
        <p className="mt-1 text-sm text-muted">We hit an unexpected problem. Your funds and trades are not affected.</p>
        {error.digest && <p className="num mt-2 text-[11px] text-muted">Ref {error.digest}</p>}
        <div className="mt-6 flex gap-2"><button onClick={reset} className="btn-primary flex-1">Try again</button><Link href="/home" className="btn-ghost flex-1">Home</Link></div>
      </div>
    </main>
  );
}
