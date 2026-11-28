'use client';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtPrice } from '@/lib/client/format';
import { ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';

export const KIND_LABEL: Record<string, string> = { limit_buy: 'Limit buy', limit_sell: 'Limit sell', take_profit: 'Take profit', stop_loss: 'Stop loss' };
const STATUS: Record<string, { text: string; cls: string }> = {
  active: { text: 'Waiting', cls: 'text-brand' }, triggered: { text: 'Placing…', cls: 'text-yellow-300' }, submitted: { text: 'Placing…', cls: 'text-yellow-300' },
  filled: { text: 'Filled', cls: 'text-up' }, failed: { text: 'Failed', cls: 'text-down' }, cancelled: { text: 'Cancelled', cls: 'text-muted' }, expired: { text: 'Expired', cls: 'text-muted' },
};
export interface LimitItem {
  id: string; kind: string; trigger_price_usd: number; amount_usd: number | null; percent: number | null; status: string; error: string | null; expires_at: string;
  mint: string; symbol: string; logo_url: string | null; currentPriceUsd: number | null;
}

/** How far the price still has to move: "−8.2% to go". */
function toGo(it: LimitItem): string | null {
  if (!it.currentPriceUsd || it.status !== 'active') return null;
  const pct = ((it.trigger_price_usd - it.currentPriceUsd) / it.currentPriceUsd) * 100;
  return `${pct > 0 ? '+' : ''}${pct.toFixed(1)}% to go`;
}

export function OrderRow({ it, onCancel, cancelling, showToken }: { it: LimitItem; onCancel?: () => void; cancelling?: boolean; showToken?: boolean }) {
  const s = STATUS[it.status] ?? STATUS.active;
  const what = it.amount_usd != null ? `Spend $${Number(it.amount_usd).toFixed(2)}` : `Sell ${it.percent}%`;
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-white/[.05] p-3">
      {showToken && <Link href={`/trade/${it.mint}`}><TokenAvatar src={it.logo_url} symbol={it.symbol} size={36} /></Link>}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{showToken ? `${it.symbol} · ` : ''}{KIND_LABEL[it.kind] ?? it.kind} at <span className="num">{fmtPrice(it.trigger_price_usd)}</span></p>
        <p className="truncate text-xs text-muted">{what}{toGo(it) ? ` · ${toGo(it)}` : ''}{it.error && it.status === 'failed' ? ` · ${it.error}` : ''}</p>
      </div>
      <div className="text-right">
        <p className={`text-xs font-semibold ${s.cls}`}>{s.text}</p>
        {it.status === 'active' && onCancel && <button onClick={onCancel} disabled={cancelling} className="text-xs text-muted underline hover:text-white">Cancel</button>}
      </div>
    </li>
  );
}

/** The user's waiting orders (for one token when `mint` is given, otherwise all of them). */
export function OpenOrders({ mint, showToken }: { mint?: string; showToken?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['limit-orders', 'open', mint ?? 'all'], queryFn: () => api<{ items: LimitItem[] }>(`/limit-orders?scope=open${mint ? `&mint=${mint}` : ''}`), refetchInterval: 10_000 });
  const cancel = useMutation({ mutationFn: (id: string) => api(`/limit-orders/${id}`, { method: 'DELETE' }), onSuccess: () => qc.invalidateQueries({ queryKey: ['limit-orders'] }) });
  if (q.isLoading) return <Skeleton className="h-16 rounded-2xl" />;
  const items = q.data?.items ?? [];
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      <p className="px-1 text-xs font-semibold text-muted">Your open orders</p>
      <ul className="space-y-2">{items.map((it) => <OrderRow key={it.id} it={it} showToken={showToken} cancelling={cancel.isPending} onCancel={() => cancel.mutate(it.id)} />)}</ul>
      <ErrorNote error={cancel.error} />
    </div>
  );
}
