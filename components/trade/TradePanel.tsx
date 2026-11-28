'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/client/api';
import { fmtUsd, explorerTx } from '@/lib/client/format';
import { LimitPanel } from '@/components/trade/LimitPanel';
import { useTrade } from '@/components/trade/store';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import { Icon } from '@/components/ui/Icon';
import { useSheet } from '@/components/wallet/sheet-store';

interface Props { mint: string; symbol: string; decimals: number; blocked?: boolean; onPickToken?: () => void }

const BUY_USD = [1, 2, 5, 10];            // dollar buttons: people think in dollars, so SOL buys convert them at the live price
const FEE_RESERVE_SOL = 0.01;               // Max never spends this: network fees + one-time token account rent
const SELL_PRESETS = [25, 50, 75, 100];
const SLIPPAGE = [50, 100, 300, 500];

const fromBase = (v: string, d: number) => {
  const n = BigInt(v), base = 10n ** BigInt(d);
  const w = n / base, f = (n % base).toString().padStart(d, '0').slice(0, Math.min(d, 6)).replace(/0+$/, '');
  return `${w}${f ? '.' + f : ''}`;
};

interface QuoteRes {
  quoteId: string; estOut: string; minOut: string; expiresAt: string; quoteAsset: 'SOL' | 'USDC';
  disclosure: { zyvaFee: { rateBps: number; usd: string; tier: string; amount: string; asset: string }; networkFee: { lamports: string };
    priceImpactPct: string; maxSlippageBps: number; notionalUsd: string };
}
interface OrderRes { order: { id: string; status: string; tx_hash: string | null; error_code: string | null; error_detail: string | null }; fill: any | null }

export function TradePanel({ mint, symbol, decimals, blocked, onPickToken }: Props) {
  const t = useTrade();
  const [mode, setMode] = useState<'market' | 'limit'>('market');
  const qc = useQueryClient();
  const [debounced, setDebounced] = useState({ amount: t.amount, percent: t.percent });
  const [orderId, setOrderId] = useState<string | null>(null);
  const submitting = useRef(false);

  useEffect(() => { const h = setTimeout(() => setDebounced({ amount: t.amount, percent: t.percent }), 350); return () => clearTimeout(h); }, [t.amount, t.percent]);

  const portfolio = useQuery({ queryKey: ['portfolio'], queryFn: () => api<any>('/portfolio'), refetchInterval: 20_000 });
  const bal = useMemo(() => {
    const b = portfolio.data?.balances?.find((x: any) => x.asset === t.quoteAsset);
    const pos = portfolio.data?.positions?.find((p: any) => p.mint === mint);
    return { quote: b?.amount ?? '0', token: pos?.qty ?? '0' };
  }, [portfolio.data, t.quoteAsset, mint]);

  const ready = t.side === 'buy' ? Number(debounced.amount) > 0 : Number(debounced.amount) > 0 || !!debounced.percent;
  const quote = useQuery<QuoteRes, ApiError>({
    queryKey: ['quote', mint, t.side, t.quoteAsset, debounced.amount, debounced.percent, t.slippageBps],
    queryFn: () => api<QuoteRes>('/quotes', { method: 'POST', body: JSON.stringify({
      mint, side: t.side, quoteAsset: t.quoteAsset, slippageBps: t.slippageBps,
      ...(t.side === 'sell' && debounced.percent ? { percent: debounced.percent } : { amount: debounced.amount }) }) }),
    enabled: ready && !blocked && !orderId,
    refetchInterval: 5_000,            // live quote refresh every 5s while the panel is open
    retry: false, gcTime: 0,
  });

  const order = useQuery<OrderRes>({
    queryKey: ['order', orderId], queryFn: () => api<OrderRes>(`/orders/${orderId}`), enabled: !!orderId,
    refetchInterval: (q) => (['finalized', 'confirmed', 'failed', 'rejected', 'expired'].includes(q.state.data?.order.status ?? '') ? false : 600),
  });
  const status = order.data?.order.status;
  useEffect(() => { if (status === 'confirmed' || status === 'finalized') { qc.invalidateQueries({ queryKey: ['portfolio'] }); qc.invalidateQueries({ queryKey: ['wallet-history'] }); qc.invalidateQueries({ queryKey: ['tx-history'] }); } }, [status, qc]);

  const submit = useMutation({
    mutationFn: async () => {
      let q = quote.data!;
      const body = () => JSON.stringify({ mint, side: t.side, quoteAsset: t.quoteAsset, slippageBps: t.slippageBps,
        ...(t.side === 'sell' && debounced.percent ? { percent: debounced.percent } : { amount: debounced.amount }) });
      // A quote lives 10s. If it ran out while the user was reading (or the network was slow), get a fresh one and go on, as long as the price
      // has not moved against them by more than their slippage setting. Otherwise show the new price and let them decide.
      const refresh = async () => {
        const n = await api<QuoteRes>('/quotes', { method: 'POST', body: body() });
        if (BigInt(n.estOut) < (BigInt(q.estOut) * BigInt(10_000 - t.slippageBps)) / 10_000n) {
          qc.setQueryData(['quote', mint, t.side, t.quoteAsset, debounced.amount, debounced.percent, t.slippageBps], n);
          throw new Error('The price moved. Check the new amount above and tap again.');
        }
        qc.setQueryData(['quote', mint, t.side, t.quoteAsset, debounced.amount, debounced.percent, t.slippageBps], n);
        q = n;
      };
      const place = () => api<{ orderId: string }>('/orders', { method: 'POST', body: JSON.stringify({ quoteId: q.quoteId }), idempotent: `order-${q.quoteId}` });
      if (Date.now() > new Date(q.expiresAt).getTime() - 1500) await refresh();
      try { return await place(); }
      catch (e: any) { if (e?.code === 'QUOTE_EXPIRED') { await refresh(); return await place(); } throw e; }
    },
    onSuccess: (r) => { setOrderId(r.orderId); },
    onSettled: () => { submitting.current = false; },
  });

  const reset = () => { setOrderId(null); useTrade.getState().set({ amount: '', percent: null }); };
  const q = quote.data;
  const d = q?.disclosure;
  const qDecimals = t.quoteAsset === 'SOL' ? 9 : 6;
  const outLabel = q ? (t.side === 'buy' ? `${fromBase(q.estOut, decimals)} ${symbol}` : `${fromBase(q.estOut, qDecimals)} ${t.quoteAsset}`) : '—';
  const expired = quote.error?.code === 'QUOTE_EXPIRED';

  let overlay: React.ReactNode = null;
  if (orderId) {
    const done = status === 'confirmed' || status === 'finalized';
    const bad = status === 'failed' || status === 'rejected' || status === 'expired';
    overlay = (
      <div className="fixed inset-0 z-[120] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Trade status">
        <button aria-label="Close" className="absolute inset-0 cursor-default bg-black/70 backdrop-blur-sm" onClick={() => { if (done || bad) reset(); }} />
        <div className="card relative w-full max-w-sm space-y-3 bg-panel p-5 shadow-2xl" aria-live="polite">
        <p className="text-lg font-bold">{done ? (t.side === 'buy' ? `You got ${symbol} 🎉` : 'Sold ✓') : bad ? 'That one didn’t go through' : t.side === 'buy' ? `Getting your ${symbol}…` : `Selling your ${symbol}…`}</p>
        {!bad && (
          <ol className="space-y-2 text-sm" aria-label="Progress">
            <li className="flex items-center gap-2.5"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-up/20 text-up"><Icon name="check" size={12} /></span>Order placed</li>
            <li className={`flex items-center gap-2.5 ${done ? '' : 'text-white'}`}>{done ? <span className="flex h-5 w-5 items-center justify-center rounded-full bg-up/20 text-up"><Icon name="check" size={12} /></span> : <span className="flex h-5 w-5 items-center justify-center"><Spinner /></span>}{done ? 'Confirmed on Solana' : 'Confirming on Solana, usually a few seconds'}</li>
          </ol>)}
        {bad && <ErrorNote error={new Error(order.data?.order.error_detail ?? 'The order failed. Nothing was charged except network fees if the transaction landed.')} />}
        {done && order.data?.fill && (
          <dl className="space-y-1 text-sm">
            <Row k="Zyva fee" v={`${(order.data.fill.fee_rate_bps / 100).toFixed(2)}% (${order.data.fill.fee_tier}) · ${fmtUsd(order.data.fill.fee_usd)}`} />
            <Row k="Network fee" v={fmtUsd(order.data.fill.gas_usd)} />
            <Row k="Price" v={`$${Number(order.data.fill.price_usd).toPrecision(5)}`} />
          </dl>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {order.data?.order.tx_hash && <a className="text-brand underline" href={explorerTx(order.data.order.tx_hash)} target="_blank" rel="noreferrer">View on explorer</a>}
          
        </div>
        {done && <a className="btn-primary block w-full text-center" href={`/transactions/${encodeURIComponent('order:' + orderId)}`}>View transaction details</a>}
        {(done || bad) && <button className="btn-ghost w-full" onClick={reset}>{done ? 'Done' : 'Try again'}</button>}
        </div>
      </div>
    );
  }


  const buy = t.side === 'buy';
  const payBal = buy ? bal.quote : bal.token;
  const payAsset = buy ? t.quoteAsset : symbol;
  const empty = Number(payBal) <= 0;
  const majorsQ = useQuery({ queryKey: ['majors'], queryFn: () => api<{ tokens: any[] }>('/markets/majors'), staleTime: 30_000, retry: false });
  const solUsd = Number(majorsQ.data?.tokens?.find((x: any) => x.symbol === 'SOL')?.priceUsd ?? 0);
  const px = t.quoteAsset === 'SOL' ? solUsd : 1;
  const amtNum = Number(t.amount) || 0;
  const amtUsd = buy && px > 0 && amtNum > 0 ? amtNum * px : 0;
  const balUsd = buy && px > 0 ? Number(payBal) * px : 0;
  const usdToAmt = (usd: number) => (t.quoteAsset === 'SOL' ? String(Math.ceil((usd / solUsd) * 1.01 * 1e4) / 1e4) : String(usd));
  // Preset buttons act at once: no typing delay before the quote starts.
  const now = (u: { amount?: string; percent?: number | null }) => { t.set({ amount: u.amount ?? '', percent: u.percent ?? null }); setDebounced({ amount: u.amount ?? '', percent: u.percent ?? null }); };
  // The exact figure a sell percentage stands for, shown in the box (100% shows the full balance as is).
  const percentAmount = (pct: number) => {
    if (pct >= 100) return String(bal.token);
    const [w, f = ''] = String(bal.token).split('.');
    const base = BigInt(w + f.padEnd(decimals, '0').slice(0, decimals));
    const part = (base * BigInt(pct)) / 100n;
    const d = 10n ** BigInt(decimals), frac = (part % d).toString().padStart(decimals, '0').replace(/0+$/, '');
    return `${part / d}${frac ? '.' + frac : ''}`;
  };
  const maxBuy = () => { const n = Number(payBal); const v = t.quoteAsset === 'SOL' ? Math.max(0, n - FEE_RESERVE_SOL) : n; now({ amount: v > 0 ? String(Math.floor(v * 1e6) / 1e6) : '' }); };
  // Dollar entry: for SOL buys the box takes dollars by default (people think in $), and we convert to SOL for the order.
  const [usdMode, setUsdMode] = useState(true);
  const [usdText, setUsdText] = useState('');
  const typing = useRef(false);
  const dollar = buy && t.quoteAsset === 'SOL' && usdMode && px > 0;
  const solFromUsd = (usd: number) => String(Math.ceil((usd / solUsd) * 1e5) / 1e5);
  useEffect(() => {   // keep the dollar box in step when the amount is changed by a button, Max or a reset (not while typing)
    if (typing.current) { typing.current = false; return; }
    if (!dollar) return;
    setUsdText(t.amount === '' ? '' : String(Math.round(Number(t.amount) * px * 100) / 100));
  }, [t.amount, dollar, px]); // eslint-disable-line react-hooks/exhaustive-deps
  const flip = () => t.set({ side: buy ? 'sell' : 'buy', amount: '', percent: null });
  const cycle = () => t.set({ quoteAsset: t.quoteAsset === 'SOL' ? 'USDC' : 'SOL', amount: buy ? '' : t.amount });
  const AssetChip = ({ label, onClick, hint }: { label: string; onClick?: () => void; hint?: string }) => (
    <button type="button" onClick={onClick} disabled={!onClick} title={hint} className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[.08] px-3 py-2 text-sm font-bold enabled:hover:bg-white/15">
      {label}{onClick && <span className="text-[10px] text-muted">▾</span>}
    </button>);

  const modeTabs = (
    <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white/[.05] p-1 text-sm font-semibold" role="tablist" aria-label="Order type">
      {(['market', 'limit'] as const).map((m) => <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`rounded-xl py-1.5 capitalize ${mode === m ? 'bg-white/15 text-white' : 'text-muted'}`}>{m}</button>)}
    </div>);
  if (mode === 'limit') return <div className="space-y-3">{modeTabs}<LimitPanel mint={mint} symbol={symbol} blocked={blocked} onPickToken={onPickToken} /></div>;
  return (
    <div className="space-y-2">
      {overlay}
      {modeTabs}
      <div className="rounded-3xl border border-white/10 bg-white/[.04] p-4">
        <div className="mb-2 flex items-center justify-between text-xs text-muted">
          <span>You pay</span>
          <span className="num">Balance {payBal}{buy && balUsd > 0 && <span className="text-muted"> (≈ {fmtUsd(balUsd)})</span>}{!empty && <button className="ml-2 font-semibold text-brand" title={buy && t.quoteAsset === 'SOL' ? 'Keeps 0.01 SOL for network fees' : undefined} onClick={() => (buy ? maxBuy() : now({ percent: 100 }))}>Max</button>}</span>
        </div>
        <div className="flex items-center gap-3">
          {dollar && <span className="num -mr-2 text-3xl font-semibold text-white/60">$</span>}
          <input id="amt" aria-label="Amount to pay" inputMode="decimal" className="num min-w-0 flex-1 bg-transparent text-3xl font-semibold outline-none placeholder:text-white/25" placeholder="0" value={t.percent ? percentAmount(t.percent) : dollar ? usdText : t.amount}
            onChange={(e) => { const v = e.target.value.replace(/[^0-9.]/g, ''); if (dollar) { typing.current = true; setUsdText(v); t.set({ amount: Number(v) > 0 ? solFromUsd(Number(v)) : '', percent: null }); } else t.set({ amount: v, percent: null }); }} />
          {buy ? <AssetChip label={t.quoteAsset} onClick={cycle} hint="Switch between SOL and USDC" /> : <AssetChip label={symbol} onClick={onPickToken} />}
        </div>
        {buy && t.quoteAsset === 'SOL' && px > 0 && <button type="button" onClick={() => setUsdMode(!usdMode)} className="float-right text-xs font-semibold text-brand">{usdMode ? 'Enter in SOL' : 'Enter in USD'}</button>}
        {buy && <p className="num mt-1 min-h-4 text-xs text-muted">{dollar ? (amtNum > 0 ? `≈ ${amtNum} SOL` : `1 SOL ≈ ${fmtUsd(solUsd)}`) : amtUsd > 0 ? `≈ ${fmtUsd(amtUsd)}` : t.quoteAsset === 'SOL' && solUsd > 0 ? `1 SOL ≈ ${fmtUsd(solUsd)}` : ''}{buy && t.quoteAsset === 'SOL' && amtNum > 0 && amtNum > Number(payBal) - FEE_RESERVE_SOL && amtNum <= Number(payBal) ? ' · leave a little SOL for fees' : ''}</p>}
        <div className="mt-3 grid grid-cols-4 gap-2">
          {buy
            ? BUY_USD.map((u) => <button key={u} disabled={px <= 0} className="chip justify-center !py-1.5 disabled:opacity-40" onClick={() => { typing.current = dollar; if (dollar) setUsdText(String(u)); now({ amount: usdToAmt(u) }); }}>${u}</button>)
            : SELL_PRESETS.map((p) => <button key={p} className={`chip justify-center !py-1.5 ${t.percent === p ? 'chip-on' : ''}`} onClick={() => now({ percent: p })}>{p}%</button>)}
        </div>
      </div>

      <div className="relative z-10 -my-4 flex justify-center">
        <button type="button" onClick={flip} aria-label="Flip buy and sell" className="flex h-10 w-10 items-center justify-center rounded-full border-4 border-bg bg-brand text-bg transition active:rotate-180"><Icon name="swap" size={18} /></button>
      </div>

      <div className="rounded-3xl border border-white/10 bg-white/[.04] p-4 pt-5">
        <p className="mb-2 text-xs text-muted">You receive (est.)</p>
        <div className="flex items-center gap-3">
          <p className={`num min-w-0 flex-1 truncate text-3xl font-semibold ${quote.isFetching ? 'animate-pulse' : ''}`}>{q ? (buy ? fromBase(q.estOut, decimals) : fromBase(q.estOut, qDecimals)) : <span className="text-white/25">0</span>}</p>
          {buy ? <AssetChip label={symbol} onClick={onPickToken} /> : <AssetChip label={t.quoteAsset} onClick={cycle} hint="Switch between SOL and USDC" />}
        </div>
      </div>

      <dl className="space-y-1.5 rounded-2xl bg-white/[.03] p-3 text-sm" aria-label="Fee breakdown">
        <Row k="Zyva fee" v={d ? `${(d.zyvaFee.rateBps / 100).toFixed(2)}% · ${fmtUsd(d.zyvaFee.usd)}` : '—'} strong />
        <Row k="Network fee" v={d ? `~${(Number(d.networkFee.lamports) / 1e9).toFixed(5)} SOL` : '—'} />
        <Row k="Price impact" v={d ? `${(Number(d.priceImpactPct) * 100).toFixed(2)}%` : '—'} />
        <div className="flex items-center justify-between gap-2"><dt className="text-muted">Max slippage</dt>
          <dd className="flex gap-1">{SLIPPAGE.map((s) => <button key={s} onClick={() => t.set({ slippageBps: s })} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${t.slippageBps === s ? 'bg-brand text-bg' : 'bg-white/[.07] text-muted'}`}>{s / 100}%</button>)}</dd></div>
      </dl>

      {quote.error && !expired && <ErrorNote error={quote.error} />}
      {submit.error && <ErrorNote error={submit.error} />}
      {blocked && <ErrorNote error={new Error('This token is blocked for safety reasons.')} />}

      {(() => {
        const amt = Number(t.amount) || 0;
        const over = buy ? amt > Number(bal.quote) : !t.percent && amt > Number(bal.token);
        if (buy && empty) return <button className="btn-primary w-full !py-3.5 text-base" onClick={() => useSheet.getState().open('deposit')}>Deposit {t.quoteAsset} to buy</button>;
        if (!buy && empty) return <button disabled className="btn-ghost w-full !py-3.5 text-base opacity-60">You don&apos;t hold any {symbol}</button>;
        if (over) return <button disabled className="btn-ghost w-full !py-3.5 text-base opacity-70">Not enough {payAsset}</button>;
        return (
          <button className={buy ? 'btn-up w-full !py-3.5 text-base' : 'btn-down w-full !py-3.5 text-base'}
            disabled={!q || submit.isPending || blocked || expired}
            onClick={() => { if (submitting.current) return; submitting.current = true; submit.mutate(); }}>
            {submit.isPending ? <Spinner /> : !amt && !t.percent ? 'Enter an amount' : `${buy ? 'Buy' : 'Sell'} ${symbol}`}
          </button>);
      })()}
      <p className="text-center text-[11px] text-muted">Quotes refresh every 5s. Every trade is simulated before it is signed.</p>
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className="flex justify-between gap-2"><dt className="text-muted">{k}</dt><dd className={`num text-right ${strong ? 'font-semibold' : ''}`}>{v}</dd></div>;
}
