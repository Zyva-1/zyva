'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPrice, fmtUsd, pnlClass } from '@/lib/client/format';
import { Empty, ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { pct, type Account, type Position } from './types';

function PositionCard({ p, onClose, busy }: { p: Position; onClose: (coin: string, percent: number) => void; busy: boolean }) {
  const near = p.distanceToLiq != null && p.distanceToLiq < 0.1;
  return (
    <li className="card p-4">
      <div className="flex items-center gap-3">
        <TokenAvatar symbol={p.coin} size={36} />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{p.coin} <span className={`ml-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${p.side === 'long' ? 'bg-up/15 text-up' : 'bg-down/15 text-down'}`}>{p.side.toUpperCase()} {p.leverage}x</span></p>
          <p className="text-xs text-muted">{p.size} {p.coin} · {fmtUsd(p.notional)}</p>
        </div>
        <div className="text-right"><p className={`num text-lg font-bold ${pnlClass(p.pnl)}`}>{fmtUsd(p.pnl, { sign: true })}</p><p className={`num text-xs font-semibold ${pnlClass(p.roe)}`}>{pct(p.roe)}</p></div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
        {[['Entry', `$${fmtPrice(p.entryPx)}`], ['Mark', `$${fmtPrice(p.markPx)}`], ['Liquidation', p.liquidationPx ? `$${fmtPrice(p.liquidationPx)}` : 'None'], ['Margin', fmtUsd(p.margin)]].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className={`num font-semibold ${k === 'Liquidation' && near ? 'text-down' : ''}`}>{v}</dd></div>)}
      </dl>
      {near && <p className="mt-2 rounded-lg bg-down/10 px-2.5 py-1.5 text-xs text-down">Close to liquidation ({((p.distanceToLiq ?? 0) * 100).toFixed(1)}% away). Close some of it or add funds to your perps account.</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button disabled={busy} onClick={() => onClose(p.coin, 50)} className="btn-ghost !py-2 text-sm disabled:opacity-40">Close 50%</button>
        <button disabled={busy} onClick={() => onClose(p.coin, 100)} className="btn-ghost !py-2 text-sm disabled:opacity-40">Close all</button>
      </div>
    </li>
  );
}

export function PositionsPanel({ acct }: { acct: Account }) {
  const [tab, setTab] = useState<'pos' | 'orders' | 'history'>('pos');
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['perps-account'] });
  const close = useMutation({ mutationFn: (v: { coin: string; percent: number }) => api<{ filled: boolean; error: string | null }>('/perps/close', { method: 'POST', body: JSON.stringify(v) }), onSuccess: refresh });
  const cancel = useMutation({ mutationFn: (v: { coin: string; oid: number }) => api('/perps/cancel', { method: 'POST', body: JSON.stringify(v) }), onSuccess: refresh });
  const hist = useQuery({ queryKey: ['perps-history'], queryFn: () => api<{ items: any[] }>('/perps/history'), enabled: tab === 'history', staleTime: 15_000 });
  const tabs: [typeof tab, string][] = [['pos', `Positions (${acct.positions.length})`], ['orders', `Orders (${acct.orders.length})`], ['history', 'History']];
  return (
    <div className="space-y-3">
      <div className="flex gap-2 text-sm font-semibold" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-full px-4 py-1.5 ${tab === k ? 'bg-white/15 text-white' : 'bg-white/[.05] text-muted'}`}>{l}</button>)}</div>
      <ErrorNote error={close.error ?? cancel.error} />
      {close.data && !close.data.filled && <p className="rounded-xl bg-down/10 p-3 text-xs text-down">{close.data.error}</p>}
      {tab === 'pos' && (acct.positions.length === 0 ? <Empty title="No open positions" hint="Pick a market, choose long or short, and set your leverage." /> : <ul className="space-y-3">{acct.positions.map((p) => <PositionCard key={p.coin} p={p} busy={close.isPending} onClose={(coin, percent) => close.mutate({ coin, percent })} />)}</ul>)}
      {tab === 'orders' && (acct.orders.length === 0 ? <Empty title="No open orders" /> : <ul className="space-y-2">{acct.orders.map((o) => <li key={o.oid} className="card flex items-center gap-3 p-3 text-sm"><TokenAvatar symbol={o.coin} size={28} /><span className="flex-1 font-semibold">{o.side === 'buy' ? 'Buy' : 'Sell'} {o.size} {o.coin} at ${fmtPrice(o.price)}</span><button className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => cancel.mutate({ coin: o.coin, oid: o.oid })}>Cancel</button></li>)}</ul>)}
      {tab === 'history' && (hist.isLoading ? <Skeleton className="h-32 rounded-3xl" /> : !hist.data?.items.length ? <Empty title="No trades yet" /> : (
        <ul className="space-y-2">{hist.data.items.map((f, i) => <li key={i} className="card flex items-center gap-3 p-3 text-sm"><TokenAvatar symbol={f.coin} size={28} /><span className="min-w-0 flex-1"><b>{f.dir}</b> {f.coin}<span className="block text-xs text-muted">{f.size} at ${fmtPrice(f.px)} · {new Date(f.time).toLocaleString()}</span></span>{f.pnl !== 0 && <span className={`num font-semibold ${pnlClass(f.pnl)}`}>{fmtUsd(f.pnl, { sign: true })}</span>}</li>)}</ul>
      ))}
    </div>
  );
}
