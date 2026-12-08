'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPct, fmtUsd, pnlClass } from '@/lib/client/format';
import { TokenAvatar } from '@/components/ui/bits';

/** Coins bought on Base, Ethereum or BNB Chain. Shows nothing until the user has bought one. */
export function EvmHoldings({ hidden = false }: { hidden?: boolean }) {
  const q = useQuery({ queryKey: ['evm-holdings'], queryFn: () => api<{ items: any[] }>('/evm/holdings'), refetchInterval: 30_000, retry: false });
  const items = q.data?.items ?? [];
  if (!items.length) return null;
  const m = (v: string) => (hidden ? '••••' : v);
  return (
    <section className="space-y-2" aria-label="Coins on other networks">
      <h2 className="px-1 text-sm font-semibold text-muted">On other networks</h2>
      <ul className="space-y-3">
        {items.map((a) => (
          <li key={`${a.chain}:${a.address}`} className="card p-3">
            <Link href={`/trade/evm/${a.chain}/${a.address}`} className="flex items-center gap-3 rounded-xl hover:bg-white/[.04]">
              <TokenAvatar src={a.imageUrl} symbol={a.symbol} size={44} />
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{a.symbol} <span className="ml-1 rounded-full border border-white/15 px-1.5 text-[10px] font-semibold text-muted">{a.chainName}</span></span><span className="num block truncate text-xs text-muted">{m(a.amount.toLocaleString('en', { maximumSignificantDigits: 8 }))}</span></span>
              <span className="text-right"><span className="num block font-semibold">{a.usd == null ? '—' : m(fmtUsd(a.usd))}</span><span className={`num block text-xs font-semibold ${pnlClass(a.change24)}`}>{a.change24 == null ? '—' : fmtPct(a.change24)}</span></span>
            </Link>
          </li>))}
      </ul>
    </section>
  );
}
