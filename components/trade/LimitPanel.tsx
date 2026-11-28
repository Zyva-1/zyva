'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPrice, fmtUsd } from '@/lib/client/format';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import { OpenOrders } from '@/components/trade/OpenOrders';

const BUY_DROPS = [5, 10, 20, 30];
const TP_RISES = [10, 25, 50, 100];
const SL_DROPS = [10, 20, 30];
const BUY_USD = [1, 2, 5, 10];
const SELL_PCT = [25, 50, 75, 100];

/** Round a price to something readable but precise enough for tiny prices (0.000012345). */
const nice = (n: number) => (n >= 1 ? String(Number(n.toFixed(4))) : String(Number(n.toPrecision(4))));

export function LimitPanel({ mint, symbol, blocked, onPickToken }: { mint: string; symbol: string; blocked?: boolean; onPickToken?: () => void }) {
  const qc = useQueryClient();
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const info = useQuery({ queryKey: ['token', mint], queryFn: () => api<any>(`/tokens/${mint}`), refetchInterval: 15_000 });
  const price: number = Number(info.data?.market?.priceUsd ?? 0);
  const [buyAt, setBuyAt] = useState(''); const [buyUsd, setBuyUsd] = useState('');
  const [tp, setTp] = useState(''); const [sl, setSl] = useState(''); const [pct, setPct] = useState(100);
  const [done, setDone] = useState<string | null>(null);
  const vs = (v: string) => (price > 0 && Number(v) > 0 ? ((Number(v) - price) / price) * 100 : null);
  const pctText = (v: string) => { const d = vs(v); return d == null ? '' : `${d > 0 ? '+' : ''}${d.toFixed(1)}% from now`; };

  const place = useMutation({
    mutationFn: () => {
      const orders = side === 'buy'
        ? [{ kind: 'limit_buy', triggerPriceUsd: Number(buyAt), amountUsd: Number(buyUsd) }]
        : [...(Number(tp) > 0 ? [{ kind: 'take_profit', triggerPriceUsd: Number(tp), percent: pct }] : []), ...(Number(sl) > 0 ? [{ kind: 'stop_loss', triggerPriceUsd: Number(sl), percent: pct }] : [])];
      return api('/limit-orders', { method: 'POST', body: JSON.stringify({ mint, orders }) });
    },
    onSuccess: () => {
      setDone(side === 'buy' ? `Limit buy placed. Zyva buys ${symbol} when it drops to ${fmtPrice(Number(buyAt))}.` : `Order placed. Zyva sells when the price reaches your target.`);
      setBuyAt(''); setBuyUsd(''); setTp(''); setSl('');
      qc.invalidateQueries({ queryKey: ['limit-orders'] });
    },
  });
  const ready = side === 'buy' ? Number(buyAt) > 0 && Number(buyUsd) > 0 : (Number(tp) > 0 || Number(sl) > 0);
  const chip = (on: boolean) => `chip justify-center !py-1.5 ${on ? 'chip-on' : ''}`;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/[.05] p-1 text-sm font-semibold">
        {(['buy', 'sell'] as const).map((s) => <button key={s} onClick={() => { setSide(s); setDone(null); place.reset(); }} className={`rounded-xl py-2 ${side === s ? (s === 'buy' ? 'bg-up text-bg' : 'bg-down text-bg') : 'text-muted'}`}>{s === 'buy' ? 'Buy' : 'Sell'}</button>)}
      </div>
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="text-xs text-muted">{symbol} now <span className="num font-semibold text-white">{price > 0 ? fmtPrice(price) : '…'}</span></p>
        {onPickToken && <button type="button" onClick={onPickToken} aria-label={`Change token, currently ${symbol}`} className="chip !py-1 text-xs">{symbol} ▾ Change coin</button>}
      </div>

      {side === 'buy' ? (
        <div className="space-y-3 rounded-3xl border border-white/10 bg-white/[.04] p-4">
          <div>
            <label className="label" htmlFor="lb-at">Buy when the price drops to</label>
            <div className="flex items-center gap-2"><span className="num text-2xl text-white/60">$</span>
              <input id="lb-at" className="num min-w-0 flex-1 bg-transparent text-2xl font-semibold outline-none placeholder:text-white/25" inputMode="decimal" placeholder="0" value={buyAt} onChange={(e) => setBuyAt(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
            <p className="num mt-1 min-h-4 text-xs text-muted">{pctText(buyAt)}</p>
            <div className="mt-2 grid grid-cols-4 gap-2">{BUY_DROPS.map((d) => <button key={d} type="button" disabled={price <= 0} className={chip(false)} onClick={() => setBuyAt(nice(price * (1 - d / 100)))}>−{d}%</button>)}</div>
          </div>
          <div>
            <label className="label" htmlFor="lb-usd">Amount to spend</label>
            <div className="flex items-center gap-2"><span className="num text-2xl text-white/60">$</span>
              <input id="lb-usd" className="num min-w-0 flex-1 bg-transparent text-2xl font-semibold outline-none placeholder:text-white/25" inputMode="decimal" placeholder="0" value={buyUsd} onChange={(e) => setBuyUsd(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
            <div className="mt-2 grid grid-cols-4 gap-2">{BUY_USD.map((u) => <button key={u} type="button" className={chip(Number(buyUsd) === u)} onClick={() => setBuyUsd(String(u))}>${u}</button>)}</div>
          </div>
          {Number(buyAt) > 0 && Number(buyUsd) > 0 && <p className="num text-xs text-muted">You will get about {nice(Number(buyUsd) / Number(buyAt))} {symbol} if it reaches {fmtPrice(Number(buyAt))}.</p>}
          <p className="text-[11px] text-muted">Your money stays in your wallet until the order fills. Keep enough SOL there for {fmtUsd(Number(buyUsd) || 0)} plus fees.</p>
        </div>
      ) : (
        <div className="space-y-3 rounded-3xl border border-white/10 bg-white/[.04] p-4">
          <div>
            <label className="label" htmlFor="ls-tp">Take profit: sell when the price rises to</label>
            <div className="flex items-center gap-2"><span className="num text-2xl text-white/60">$</span>
              <input id="ls-tp" className="num min-w-0 flex-1 bg-transparent text-2xl font-semibold outline-none placeholder:text-white/25" inputMode="decimal" placeholder="optional" value={tp} onChange={(e) => setTp(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
            <p className="num mt-1 min-h-4 text-xs text-up">{pctText(tp)}</p>
            <div className="mt-1 grid grid-cols-4 gap-2">{TP_RISES.map((d) => <button key={d} type="button" disabled={price <= 0} className={chip(false)} onClick={() => setTp(nice(price * (1 + d / 100)))}>+{d}%</button>)}</div>
          </div>
          <div>
            <label className="label" htmlFor="ls-sl">Stop loss: sell if the price falls to</label>
            <div className="flex items-center gap-2"><span className="num text-2xl text-white/60">$</span>
              <input id="ls-sl" className="num min-w-0 flex-1 bg-transparent text-2xl font-semibold outline-none placeholder:text-white/25" inputMode="decimal" placeholder="optional" value={sl} onChange={(e) => setSl(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
            <p className="num mt-1 min-h-4 text-xs text-down">{pctText(sl)}</p>
            <div className="mt-1 grid grid-cols-3 gap-2">{SL_DROPS.map((d) => <button key={d} type="button" disabled={price <= 0} className={chip(false)} onClick={() => setSl(nice(price * (1 - d / 100)))}>−{d}%</button>)}</div>
          </div>
          <div>
            <span className="label">How much to sell</span>
            <div className="mt-1 grid grid-cols-4 gap-2">{SELL_PCT.map((p) => <button key={p} type="button" className={chip(pct === p)} onClick={() => setPct(p)}>{p}%</button>)}</div>
          </div>
          <p className="text-[11px] text-muted">Set one or both. When one triggers, the other is cancelled. You must still hold {symbol} when it triggers.</p>
        </div>
      )}

      <ErrorNote error={place.error} />
      {done && <div role="status" className="rounded-xl border border-up/40 bg-up/10 p-3 text-sm text-up">{done}</div>}
      <button className={side === 'buy' ? 'btn-up w-full !py-3.5 text-base' : 'btn-down w-full !py-3.5 text-base'} disabled={!ready || place.isPending || blocked} onClick={() => { setDone(null); place.mutate(); }}>
        {place.isPending ? <Spinner /> : side === 'buy' ? `Place limit buy` : Number(tp) > 0 && Number(sl) > 0 ? 'Place take profit + stop loss' : Number(sl) > 0 ? 'Place stop loss' : 'Place take profit'}
      </button>
      <p className="text-center text-[11px] text-muted">Zyva watches the price for you, even when you are offline. Orders last 30 days.</p>
      <OpenOrders mint={mint} />
    </div>
  );
}
