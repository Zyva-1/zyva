'use client';
import { useMemo, useState } from 'react';
import { fmtCompact, fmtPrice } from '@/lib/client/format';
import { TokenAvatar } from '@/components/ui/bits';
import { pct, type Market } from './types';

/** Searchable list of every perp market. */
export function MarketList({ items, current, onPick }: { items: Market[]; current: string; onPick: (coin: string) => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return (s ? items.filter((m) => m.coin.toLowerCase().includes(s)) : items).slice(0, 80); }, [items, q]);
  return (
    <div className="flex max-h-[70vh] flex-col">
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search markets (BTC, SOL, WIF…)" className="mb-2 w-full rounded-2xl bg-white/[.06] px-4 py-3 text-sm outline-none" />
      <ul className="-mx-1 flex-1 overflow-y-auto">
        {list.map((m) => (
          <li key={m.coin}><button onClick={() => onPick(m.coin)} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-white/[.06] ${m.coin === current ? 'bg-white/[.06]' : ''}`}>
            <TokenAvatar symbol={m.coin.replace(/^k/, '')} size={30} />
            <span className="flex-1 text-sm font-semibold">{m.coin}<span className="ml-1 text-[11px] font-normal text-muted">up to {m.maxLeverage}x · Vol {fmtCompact(m.dayVolumeUsd)}</span></span>
            <span className="text-right"><span className="num block text-sm font-semibold">${fmtPrice(m.markPx)}</span><span className={`num block text-xs font-semibold ${m.change24h >= 0 ? 'text-up' : 'text-down'}`}>{pct(m.change24h)}</span></span>
          </button></li>))}
        {list.length === 0 && <li className="py-8 text-center text-sm text-muted">No market matches that.</li>}
      </ul>
    </div>
  );
}
