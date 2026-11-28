'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtUsd } from '@/lib/client/format';
import { Empty } from '@/components/ui/bits';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useSheet } from '@/components/wallet/sheet-store';
import { useHideBalances } from '@/lib/client/privacy-store';

const KIND_ICON: Record<string, IconName> = { deposit: 'arrowDL', withdrawal: 'arrowUR', trade: 'swap', swap: 'swap' };
const FILTERS = [['all', 'All'], ['deposit', 'Deposits'], ['withdrawal', 'Withdrawals'], ['trade', 'Trades']] as const;

function dayLabel(iso: string) {
  const d = new Date(iso); const t = new Date(); const y = new Date(t); y.setDate(t.getDate() - 1);
  return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default function Transactions() {
  const { hidden, hydrate } = useHideBalances();
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>('all');
  useEffect(hydrate, [hydrate]);
  const dep = useQuery({ queryKey: ['deposits-live'], queryFn: () => api<{ items: any[] }>('/wallet/history'), refetchInterval: 8_000 });
  const hist = useInfiniteQuery({
    queryKey: ['tx-history'], initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api<{ items: any[]; nextCursor: string | null }>(`/wallet/history${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`),
    getNextPageParam: (l) => l.nextCursor,
  });
  const pending = dep.data?.items.filter((i) => i.kind === 'deposit' && i.status === 'pending') ?? [];
  const items = (hist.data?.pages.flatMap((p) => p.items) ?? []).filter((i) => filter === 'all' || i.kind === filter);
  const all = hist.data?.pages.flatMap((p) => p.items) ?? [];
  const sum = (k: string) => all.filter((i) => i.kind === k && i.usd).reduce((t, i) => t + Number(i.usd), 0);
  const mask = (v: string) => (hidden ? '••••••' : v);
  const grouped = useMemo(() => {
    const g: { day: string; list: any[] }[] = [];
    for (const i of items) { const d = dayLabel(i.at); const last = g[g.length - 1]; if (last && last.day === d) last.list.push(i); else g.push({ day: d, list: [i] }); }
    return g;
  }, [items]);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">Transactions</h1>
        <a className="btn-ghost !px-4 !py-2 text-xs" href="/api/v1/wallet/history?format=csv"><Icon name="download" size={14} />Export</a></div>
      {pending.map((p) => <div key={p.tx_hash + p.asset} role="status" className="tile flex items-center gap-2 border-brand/40 px-4 py-3 text-sm"><Icon name="clock" size={16} className="text-brand" />Deposit of {p.asset} is waiting for confirmation.</div>)}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <section className="card p-5">
            <div className="mb-4 flex flex-wrap gap-2">{FILTERS.map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={`chip ${filter === k ? 'chip-on' : ''}`}>{l}</button>)}</div>
            {items.length === 0 ? <Empty title="No activity yet" hint="Deposits, withdrawals and trades appear here." /> : grouped.map((g) => (
              <div key={g.day} className="mb-4 last:mb-0">
                <p className="mb-2 flex items-center gap-3 text-xs text-muted">{g.day}<span className="h-px flex-1 bg-white/10" /></p>
                <ul className="space-y-2">
                  {g.list.map((i, k) => (
                    <li key={k}><Link href={`/transactions/${encodeURIComponent(i.ref)}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-white/[.04]">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[.05]"><Icon name={KIND_ICON[i.kind] ?? 'swap'} size={18} /></span>
                      <div className="min-w-0 flex-1"><p className="text-sm font-semibold capitalize">{i.kind} · {i.asset}
                        {i.status !== 'confirmed' && i.status !== 'completed' && <span className="ml-2 rounded-full bg-white/10 px-2 py-0.5 text-[10px] uppercase text-muted">{i.status}</span>}</p>
                        <p className="truncate text-xs text-muted">{i.detail ?? ''}</p></div>
                      <div className="text-right">{i.usd && <p className="num text-sm font-semibold">{mask(fmtUsd(i.usd))}</p>}
                        {i.explorer && <span className="inline-flex items-center gap-1 text-xs text-muted">Details<Icon name="chevron" size={11} /></span>}</div>
                    </Link></li>
                  ))}
                </ul>
              </div>
            ))}
            {hist.hasNextPage && <button className="btn-ghost mt-4 w-full" onClick={() => hist.fetchNextPage()}>Load more</button>}
      </section>
      <aside className="space-y-4 lg:sticky lg:top-[72px] lg:self-start">
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Summary</h2>
          <dl className="space-y-3 text-sm">
            {[['Deposited', sum('deposit'), 'text-up'], ['Withdrawn', sum('withdrawal'), 'text-down'], ['Traded', sum('trade'), '']].map(([k, v, c]) => <div key={String(k)} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className={`num font-semibold ${c}`}>{mask(fmtUsd(v as number))}</dd></div>)}
            <div className="flex justify-between border-t border-white/[.07] pt-3"><dt className="text-muted">Transactions</dt><dd className="num font-semibold">{all.length}</dd></div>
          </dl>
          <div className="mt-4 grid grid-cols-2 gap-2"><button onClick={() => useSheet.getState().open('deposit')} className="btn-primary !py-2 text-sm">Deposit</button><button onClick={() => useSheet.getState().open('withdraw')} className="btn-ghost !py-2 text-sm">Withdraw</button></div>
        </section>
        <p className="px-1 text-[11px] text-muted">Totals cover the activity loaded on this page. Export the CSV for your full history.</p>
      </aside>
      </div>
    </div>
  );
}
