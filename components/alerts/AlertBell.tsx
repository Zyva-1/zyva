'use client';
import { useState } from 'react';
import { AlertForm } from './AlertForm';

/** "🔔 Alert" button on a token page: opens the alert form in a small dialog. */
export function AlertBell({ mint }: { mint: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-ghost" onClick={() => setOpen(true)}>🔔 Alert</button>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={() => setOpen(false)} role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-3xl bg-panel p-4" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><h2 className="font-bold">New alert</h2><button onClick={() => setOpen(false)} className="text-muted" aria-label="Close">✕</button></div>
            <AlertForm mint={mint} onDone={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
