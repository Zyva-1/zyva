'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

const LINKS = [['Product', '#product'], ['Social', '#social'], ['Fees', '#fees'], ['Security', '#security'], ['FAQ', '#faq']];

/** The phone menu: a hamburger button that opens the page links, Sign in and Get started. */
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', k);
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', k); };
  }, [open]);
  return (
    <div className="md:hidden">
      <button type="button" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}
        className="grid h-11 w-11 place-items-center rounded-xl border border-white/15 bg-white/[.05]">
        <span className="relative block h-3.5 w-5" aria-hidden>
          <span className={`absolute left-0 h-0.5 w-5 rounded bg-white transition-all ${open ? 'top-1.5 rotate-45' : 'top-0'}`} />
          <span className={`absolute left-0 top-1.5 h-0.5 w-5 rounded bg-white transition-opacity ${open ? 'opacity-0' : ''}`} />
          <span className={`absolute left-0 h-0.5 w-5 rounded bg-white transition-all ${open ? 'top-1.5 -rotate-45' : 'top-3'}`} />
        </span>
      </button>
      {open && (
        <div className="fixed inset-x-0 top-16 z-40 border-t border-white/10 bg-bg/95 px-5 pb-8 pt-4 backdrop-blur-xl" style={{ height: 'calc(100dvh - 4rem)' }}>
          <nav className="flex flex-col" aria-label="Menu">
            {LINKS.map(([l, h]) => <a key={l} href={h} onClick={() => setOpen(false)} className="border-b border-white/[.07] py-4 text-lg font-semibold">{l}</a>)}
          </nav>
          <div className="mt-6 grid gap-3">
            <Link href="/login" className="btn-ghost !py-3 text-center">Sign in</Link>
            <Link href="/login" className="btn-primary !py-3 text-center">Get started</Link>
          </div>
        </div>)}
    </div>);
}
