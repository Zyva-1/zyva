'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPct, fmtPrice, fmtUsd, pnlClass } from '@/lib/client/format';
import { TokenAvatar, Spinner } from '@/components/ui/bits';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_ADDR = /^0x[0-9a-fA-F]{40}$/;
const CHAIN_LABEL: Record<string, string> = { base: 'Base', ethereum: 'Ethereum', bsc: 'BNB Chain' };
/** Where a search result opens: Solana coins keep their page, coins on other networks get the multichain page. */
const pageFor = (r: any) => (r.chain ? `/trade/evm/${r.chain}/${r.mint}` : `/trade/${r.mint}`);

/** Header search: results appear while typing; Buy opens the swap pop-up right there. Pasting a mint shows it in the box with the matching token to open or buy; Enter opens the buy pop-up. */
export function HeaderSearch({ className = '' }: { className?: string }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [t, setT] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const id = setTimeout(() => setT(q.trim()), 250); return () => clearTimeout(id); }, [q]);
  useEffect(() => {
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', off); return () => document.removeEventListener('mousedown', off);
  }, []);
  const res = useQuery({ queryKey: ['hs', t], queryFn: () => api<{ results: any[] }>(`/tokens/search?chains=1&q=${encodeURIComponent(t)}`), enabled: t.length >= 2, staleTime: 20_000, retry: false });
  const list = res.data?.results?.slice(0, 6) ?? [];
  const dupes = new Set(list.map((r) => r.symbol?.toLowerCase()).filter((s, i, a) => a.indexOf(s) !== i));
  const buy = (r: any) => { setOpen(false); setQ(''); if (r.chain) router.push(pageFor(r)); else useSwapSheet.getState().open(r.mint, 'buy'); };

  return (
    <div ref={box} className={`relative ${className}`}>
      <form onSubmit={(e) => { e.preventDefault(); const v = q.trim(); if (!v) return; if (MINT.test(v)) return buy({ mint: v }); if (EVM_ADDR.test(v)) { if (list[0]) router.push(pageFor(list[0])); return; } setOpen(false); router.push(`/trade?q=${encodeURIComponent(v)}`); }}>
        <input value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onPaste={(e) => { const v = e.clipboardData.getData('text').trim(); if (MINT.test(v) || EVM_ADDR.test(v)) { e.preventDefault(); setQ(v); setT(v); setOpen(true); } }}
          className="input" placeholder="Search token, symbol or paste a contract address" aria-label="Search" />
      </form>
      {open && t.length >= 2 && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 max-md:fixed max-md:inset-x-3 max-md:top-[76px] max-md:mt-0 overflow-hidden rounded-2xl border border-white/10 bg-panel shadow-2xl">
          {res.isLoading && <div className="flex justify-center p-4"><Spinner /></div>}
          {!res.isLoading && list.length === 0 && <p className="p-4 text-sm text-muted">No token found. Check the name or paste the exact contract address.</p>}
          {dupes.size > 0 && <p className="border-b border-white/[.06] bg-yellow-500/10 px-4 py-2 text-xs text-yellow-300">Several tokens share a name. Fakes copy tickers, so verify the contract address before buying.</p>}
          <ul className="max-h-[420px] overflow-y-auto">
            {list.map((r) => (
              <li key={`${r.chain ?? 'solana'}:${r.mint}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-white/[.05]">
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => { setOpen(false); setQ(''); router.push(pageFor(r)); }}>
                  <TokenAvatar src={r.imageUrl} symbol={r.symbol} size={34} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{r.symbol}{r.chain && <span className="ml-2 rounded-full border border-white/15 px-1.5 text-[10px] font-semibold text-muted">{CHAIN_LABEL[r.chain] ?? r.chain}</span>}{dupes.has(r.symbol?.toLowerCase()) && <span className="ml-2 rounded bg-yellow-500/20 px-1.5 text-[10px] text-yellow-300">duplicate name</span>}</span>
                    <span className="block truncate text-xs text-muted">{r.name} · {r.mint.slice(0, 4)}…{r.mint.slice(-4)}</span></span>
                  <span className="text-right"><span className="num block text-sm">{fmtPrice(r.priceUsd)}</span><span className={`num block text-xs ${pnlClass(r.change?.h24)}`}>{fmtPct(r.change?.h24)}</span></span>
                  <span className="hidden text-right text-xs text-muted sm:block">Liq<br />{fmtUsd(r.liquidityUsd)}</span>
                </button>
                <button onClick={() => buy(r)} className="rounded-full bg-brand px-4 py-1.5 text-xs font-bold text-bg hover:brightness-110">Buy</button>
              </li>))}
          </ul>
        </div>)}
    </div>
  );
}
