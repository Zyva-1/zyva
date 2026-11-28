'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPrice, fmtUsd } from '@/lib/client/format';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import type { Account, Market, Quote } from './types';

function useDebounced<T>(v: T, ms: number) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

/** Long / short ticket. Pick a side, put in margin, choose leverage. The preview comes from the same maths as the real order. */
export function Ticket({ market, acct }: { market: Market; acct: Account }) {
  const [isBuy, setIsBuy] = useState(true);
  const [amt, setAmt] = useState('');
  const [lev, setLev] = useState(5);
  const max = market.maxLeverage;
  const leverage = Math.min(lev, max);
  const margin = Number(amt);
  const dm = useDebounced(margin, 250), dl = useDebounced(leverage, 250);
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['perps-quote', market.coin, isBuy, dm, dl],
    queryFn: () => api<Quote>('/perps/quote', { method: 'POST', body: JSON.stringify({ coin: market.coin, isBuy, marginUsd: dm, leverage: dl }) }),
    enabled: dm > 0, retry: false, placeholderData: (p) => p, staleTime: 3_000,
  });
  const order = useMutation({
    mutationFn: () => api<{ filled: boolean; error: string | null }>('/perps/order', { method: 'POST', body: JSON.stringify({ coin: market.coin, isBuy, marginUsd: margin, leverage }) }),
    onSuccess: (r) => { if (r.filled) setAmt(''); qc.invalidateQueries({ queryKey: ['perps-account'] }); },
  });
  const quote = margin > 0 ? q.data : undefined;
  const over = margin > acct.withdrawable + 1e-9;
  const side = isBuy ? 'Long' : 'Short';
  const moveToWipe = 100 / leverage;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/[.05] p-1 text-sm font-bold" role="tablist">
        <button role="tab" aria-selected={isBuy} onClick={() => setIsBuy(true)} className={`rounded-xl py-2.5 ${isBuy ? 'bg-up text-black' : 'text-muted'}`}>Long</button>
        <button role="tab" aria-selected={!isBuy} onClick={() => setIsBuy(false)} className={`rounded-xl py-2.5 ${!isBuy ? 'bg-down text-white' : 'text-muted'}`}>Short</button>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs text-muted"><span>Margin (what you put in)</span><span>Available {fmtUsd(acct.withdrawable)}</span></div>
        <div className="flex items-center gap-2 rounded-2xl bg-white/[.05] px-4 py-3"><input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00" className="num w-full bg-transparent text-2xl font-bold outline-none" /><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">USDC</span></div>
        <div className="mt-2 grid grid-cols-4 gap-1.5 text-center text-xs font-semibold text-muted">
          {[25, 50, 75, 100].map((p) => <button key={p} onClick={() => setAmt((Math.floor((acct.withdrawable * p) / 100 * 0.99 * 100) / 100).toString())} className="rounded-full bg-white/[.06] py-1.5 hover:bg-white/10">{p === 100 ? 'Max' : `${p}%`}</button>)}
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs"><span className="text-muted">Leverage</span><span className="num rounded-full bg-white/10 px-2.5 py-0.5 text-sm font-bold">{leverage}x</span></div>
        <input type="range" min={1} max={max} step={1} value={leverage} onChange={(e) => setLev(Number(e.target.value))} className="w-full accent-[#a3b5ff]" aria-label="Leverage" />
        <div className="mt-1 flex justify-between text-[10px] text-muted"><span>1x</span><span>{max}x max</span></div>
        {leverage >= 5 && <p className="mt-2 rounded-xl bg-down/10 p-2.5 text-xs leading-relaxed text-down">At {leverage}x, a {moveToWipe.toFixed(moveToWipe < 10 ? 1 : 0)}% move against you can wipe out your margin.</p>}
      </div>
      <dl className="space-y-1.5 rounded-2xl bg-white/[.03] p-3 text-xs">
        {[
          ['Position size', quote ? `${quote.size} ${market.coin} · ${fmtUsd(quote.notional)}` : '—'],
          ['Entry price (approx.)', quote ? `$${fmtPrice(quote.price)}` : '—'],
          ['Liquidation price', quote ? (quote.liquidationPx ? `$${fmtPrice(quote.liquidationPx)}` : 'None') : '—'],
          [`Fees (est.)`, quote ? `${fmtUsd(quote.fees.total)}  (exchange ${fmtUsd(quote.fees.hl)} + Zyva ${fmtUsd(quote.fees.zyva)})` : '—'],
        ].map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="num text-right font-semibold">{v}</dd></div>)}
      </dl>
      <ErrorNote error={order.error ?? (q.error && margin > 0 ? q.error : null)} />
      {order.data && !order.data.filled && <p className="rounded-xl bg-down/10 p-3 text-xs text-down">{order.data.error}</p>}
      {order.data?.filled && <p className="rounded-xl bg-up/10 p-3 text-xs text-up">Position opened. You can see it below.</p>}
      {over && <p className="text-xs text-down">That is more than you have available.</p>}
      <button disabled={order.isPending || !(margin > 0) || over || !quote || q.isFetching} onClick={() => order.mutate()} className={`w-full rounded-full py-3.5 text-sm font-bold disabled:opacity-40 ${isBuy ? 'bg-up text-black' : 'bg-down text-white'}`}>
        {order.isPending ? <Spinner /> : `Open ${side} ${market.coin} ${leverage}x`}
      </button>
    </div>
  );
}
