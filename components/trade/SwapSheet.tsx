'use client';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPct, fmtPrice, pnlClass } from '@/lib/client/format';
import { TokenAvatar } from '@/components/ui/bits';
import { TradePanel } from '@/components/trade/TradePanel';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';

/** Buy / Sell pop-up. Slides up on phones, centred card on desktop. */
export function SwapSheet() {
  const { mint, close } = useSwapSheet();
  const info = useQuery({ queryKey: ['token', mint], queryFn: () => api<any>(`/tokens/${mint}`), enabled: !!mint });
  useEffect(() => {
    if (!mint) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [mint, close]);
  if (!mint) return null;
  const tk = info.data?.token; const m = info.data?.market;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-label="Swap">
      <button aria-label="Close" className="absolute inset-0 cursor-default bg-black/70" onClick={close} />
      <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-white/10 p-5 pb-8 shadow-2xl md:max-w-md md:rounded-3xl md:pb-5" style={{ backgroundColor: '#0a0f30' }}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 md:hidden" />
        <div className="mb-4 flex items-center gap-3">
          {tk && <TokenAvatar src={tk.logo} symbol={tk.symbol} size={40} />}
          <div className="min-w-0 flex-1"><p className="font-bold">{tk ? tk.symbol : 'Loading…'}</p>{m && <p className="num text-xs"><span className="text-muted">{fmtPrice(m.priceUsd)}</span> <span className={pnlClass(m.change.h24)}>{fmtPct(m.change.h24)}</span></p>}</div>
          <button onClick={close} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-lg leading-none hover:bg-white/20">×</button>
        </div>
        {tk && <TradePanel key={mint} mint={mint} symbol={tk.symbol} decimals={tk.decimals} blocked={tk.blocked} />}
      </div>
    </div>
  );
}
