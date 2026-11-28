'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import { Icon } from '@/components/ui/Icon';

interface Detail { title: string; quantity: string; symbol: string; status: string; tone: 'ok' | 'bad' | 'wait'; rows: { k: string; v: string; copy?: boolean }[]; explorer: string | null }

function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" aria-label="Copy" title="Copy" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); } catch { /* clipboard blocked */ } }}
      className="ml-2 inline-flex shrink-0 align-middle text-muted hover:text-white">{done ? <span className="text-[11px] text-up">Copied</span> : <Icon name="copy" size={14} />}</button>);
}

/** Receipt for one transaction: quantity, status and the details, with a link to the blockchain explorer. */
export default function TransactionDetails() {
  const { ref } = useParams<{ ref: string }>();
  const router = useRouter();
  const q = useQuery({ queryKey: ['tx-detail', ref], queryFn: () => api<Detail>(`/wallet/transactions/${encodeURIComponent(decodeURIComponent(String(ref)))}`), refetchInterval: (s) => (s.state.data?.tone === 'wait' ? 4_000 : false) });
  const d = q.data;
  const tone = d?.tone === 'ok' ? 'text-up' : d?.tone === 'bad' ? 'text-down' : 'text-brand';
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="relative flex items-center justify-center py-1">
        <button type="button" onClick={() => (history.length > 1 ? router.back() : router.push('/transactions'))} aria-label="Back" className="absolute left-0 flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"><Icon name="arrowLeft" size={20} /></button>
        <h1 className="text-lg font-bold">{d ? `${d.title} details` : 'Details'}</h1>
      </div>
      {q.isLoading && <div className="flex justify-center py-16"><Spinner /></div>}
      {q.error && <ErrorNote error={q.error} />}
      {d && (
        <>
          <div className="space-y-2 pt-4 text-center">
            <p className="text-sm text-muted">Quantity</p>
            <p className="num break-all text-3xl font-bold">{d.quantity}{d.symbol && <span className="ml-2 text-xl">{d.symbol}</span>}</p>
            <p className={`inline-flex items-center gap-1.5 text-sm font-semibold ${tone}`}>
              {d.tone === 'ok' ? <Icon name="check" size={16} /> : d.tone === 'wait' ? <Icon name="clock" size={16} /> : null}{d.status}
            </p>
          </div>
          <dl className="card divide-y divide-white/[.06] p-2 text-sm">
            {d.rows.map((r) => (
              <div key={r.k} className="flex items-start justify-between gap-6 px-3 py-3">
                <dt className="shrink-0 text-muted">{r.k}</dt>
                <dd className="min-w-0 break-all text-right font-medium">{r.v}{r.copy && <CopyText text={r.v} />}</dd>
              </div>))}
          </dl>
          {d.explorer && <a href={d.explorer} target="_blank" rel="noreferrer" className="btn-ghost flex w-full items-center justify-center gap-2">View in Blockchain Explorer<Icon name="external" size={14} /></a>}
          <Link href="/transactions" className="block text-center text-sm text-muted hover:text-white">All transactions</Link>
        </>)}
    </div>
  );
}
