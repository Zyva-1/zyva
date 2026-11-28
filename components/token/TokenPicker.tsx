'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPct, fmtPrice, pnlClass } from '@/lib/client/format';
import { Icon } from '@/components/ui/Icon';
import { TokenAvatar } from '@/components/ui/bits';

export interface PickedToken { mint: string; symbol: string; name: string }

/** Full-screen (phone) / centred (desktop) token chooser: search any token or pick from trending. */
export function TokenPickerModal({ onPick, onClose, current }: { onPick: (t: PickedToken) => void; onClose: () => void; current?: string }) {
  const [term, setTerm] = useState('');
  const t = term.trim();
  const trending = useQuery({ queryKey: ['trending'], queryFn: () => api<{ tokens: any[] }>('/trending'), staleTime: 30_000 });
  const found = useQuery({ queryKey: ['picker-search', t], queryFn: () => api<{ results: any[] }>(`/tokens/search?q=${encodeURIComponent(t)}`), enabled: t.length >= 2 });
  const rows = t.length >= 2
    ? (found.data?.results ?? []).map((r) => ({ mint: r.mint, symbol: r.symbol, name: r.name, price: r.priceUsd, ch: r.change?.h24 ?? null, logo: r.imageUrl, verified: !!r.verified }))
    : (trending.data?.tokens ?? []).slice(0, 12).map((r) => ({ mint: r.mint, symbol: r.symbol, name: r.name, price: r.priceUsd, ch: r.change24h ?? null, logo: r.imageUrl ?? null, verified: false }));
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-label="Choose a token">
      <button aria-label="Close" className="absolute inset-0 cursor-default bg-black/70" onClick={onClose} />
      <div className="relative flex max-h-[88vh] w-full flex-col rounded-t-3xl border border-white/10 p-4 shadow-2xl md:max-w-md md:rounded-3xl" style={{ backgroundColor: '#0a0f30' }}>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">Choose a token</h2>
          <button onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-lg leading-none hover:bg-white/20">×</button></div>
        <input autoFocus className="input" placeholder="Search name, symbol or mint address" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search tokens" />
        <p className="mb-1 mt-3 px-1 text-[11px] font-medium text-muted">{t.length >= 2 ? 'Results' : 'Trending now'}</p>
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto pb-4">
          {rows.map((r) => (
            <li key={r.mint}><button onClick={() => onPick({ mint: r.mint, symbol: r.symbol, name: r.name })} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/[.06] ${current === r.mint ? 'bg-white/[.06]' : ''}`}>
              <TokenAvatar src={r.logo} symbol={r.symbol} size={36} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{r.symbol}{r.verified ? <span className="ml-1 text-xs text-emerald-400" title="Verified">✓</span> : t.length >= 2 && <span className="ml-1.5 rounded bg-white/10 px-1 py-px text-[9px] font-medium text-muted">Unverified</span>}</span><span className="block truncate text-xs text-muted">{r.name}</span></span>
              <span className="text-right text-xs"><span className="num block">{fmtPrice(r.price)}</span><span className={`num ${pnlClass(r.ch)}`}>{fmtPct(r.ch)}</span></span>
            </button></li>))}
          {(trending.isLoading || found.isLoading) && <li className="px-2 py-3 text-sm text-muted">Loading…</li>}
          {t.length >= 2 && found.data && rows.length === 0 && <li className="px-2 py-3 text-sm text-muted">No tokens found.</li>}
        </ul>
      </div>
    </div>
  );
}

/** "Change token" button for the token page: opens the chooser and goes to the token you pick. */
export function TokenPicker({ symbol }: { symbol: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label={`Change token, currently ${symbol}`} className="btn-ghost !px-4 !py-2 text-sm">Change token <Icon name="swap" size={16} /></button>
      {open && <TokenPickerModal onClose={() => setOpen(false)} onPick={(t) => { setOpen(false); router.push(`/trade/${t.mint}`); }} />}
    </>
  );
}
