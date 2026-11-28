'use client';
import Link from 'next/link';

/** A screen inside the signed-in app broke: show a message but keep the menu and navigation working. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex items-center justify-center p-4 py-16">
      <div className="card w-full max-w-sm p-8 text-center" role="alert">
        <p className="text-5xl font-extrabold text-down">!</p>
        <h1 className="mt-2 text-lg font-bold">This page hit a problem</h1>
        <p className="mt-1 text-sm text-muted">Your funds and trades are not affected. Try again, or go back home.</p>
        {error.digest && <p className="num mt-2 text-[11px] text-muted">Ref {error.digest}</p>}
        <div className="mt-6 flex gap-2"><button onClick={reset} className="btn-primary flex-1">Try again</button><Link href="/home" className="btn-ghost flex-1">Home</Link></div>
      </div>
    </div>
  );
}
