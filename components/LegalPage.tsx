import Link from 'next/link';
import { Logo } from '@/components/Logo';

/** Shared shell for public legal/support pages (no auth needed). */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="text-lg font-extrabold"><Logo height={30} /></Link>
        <Link href="/home" className="btn-ghost">Open app</Link>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8 lg:py-14">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p role="note" className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm text-yellow-300">
          Draft placeholder. Replace this text with wording reviewed by a qualified lawyer before launch.
        </p>
        <div className="card space-y-4 p-6 text-sm leading-relaxed text-slate-300 lg:p-8 lg:text-base">{children}</div>
        <nav className="flex gap-4 pt-6 text-xs text-muted"><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link><Link href="/support">Support</Link></nav>
      </main>
    </div>
  );
}
