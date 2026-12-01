'use client';
import { useQuery } from '@tanstack/react-query';
import { Coin } from '@/components/landing/mocks';

interface Px { symbol: string; name: string; priceUsd: number; change24h: number }

/** Real prices for the landing page, from the same public feed the app uses. Refreshes every 30 seconds. */
export function useLivePrices(): Map<string, Px> {
  const q = useQuery({
    queryKey: ['landing-prices'], staleTime: 20_000, refetchInterval: 30_000, retry: 1,
    queryFn: async () => {
      const r = await fetch('/api/v1/markets/majors');
      if (!r.ok) throw new Error('prices');
      return (await r.json()) as { tokens: Px[]; reference: Px[] };
    },
  });
  const m = new Map<string, Px>();
  for (const t of [...(q.data?.reference ?? []), ...(q.data?.tokens ?? [])]) m.set(t.symbol, t);
  return m;
}

export function fmtPrice(p: number): string {
  if (!isFinite(p) || p <= 0) return '—';
  if (p >= 1000) return `$${Math.round(p).toLocaleString('en')}`;
  if (p >= 1) return `$${p.toFixed(2)}`;
  return `$${p.toPrecision(3).replace(/(\.\d*?)0+$/, '$1').replace(/e-(\d+)/, '')}`.replace(/^\$(\d)e.*/, '$$$1');
}
export function fmtChange(c: number): string { return `${c >= 0 ? '+' : '−'}${Math.abs(c).toFixed(2)}%`; }

function small(p: number): string {
  // 0.0000281 style, without exponent
  if (p >= 1) return fmtPrice(p);
  const s = p.toFixed(Math.min(10, Math.max(2, 2 - Math.floor(Math.log10(p)))));
  return `$${s}`;
}
export const price = (p: number) => (p > 0 && p < 1 ? small(p) : fmtPrice(p));

export function LivePrice({ s, className = '' }: { s: string; className?: string }) {
  const x = useLivePrices().get(s);
  return <span className={className}>{x ? price(x.priceUsd) : '—'}{x && <span className={`ml-1 text-xs font-semibold ${x.change24h >= 0 ? 'text-up' : 'text-down'}`}>{fmtChange(x.change24h)}</span>}</span>;
}

export function LiveTicker({ symbols }: { symbols: string[] }) {
  const px = useLivePrices();
  const items = symbols.flatMap((s) => { const x = px.get(s); return x ? [x] : []; });
  if (!items.length) return null;
  return (
    <div className="lp-marquee flex w-max gap-10 whitespace-nowrap">
      {[...items, ...items].map((x, i) => (
        <span key={i} className="flex items-center gap-2.5 text-sm"><Coin s={x.symbol} size={22} /><b>{x.symbol}</b><span className="num text-muted">{price(x.priceUsd)}</span><span className={`num font-semibold ${x.change24h >= 0 ? 'text-up' : 'text-down'}`}>{fmtChange(x.change24h)}</span></span>))}
    </div>);
}

export function LiveRows({ symbols }: { symbols: string[] }) {
  const px = useLivePrices();
  return (
    <ul className="mt-3 divide-y divide-white/[.06]">
      {symbols.map((s) => { const x = px.get(s); return (
        <li key={s} className="flex items-center gap-3 py-2.5"><Coin s={s} size={30} /><span className="flex-1 text-[13px] font-semibold leading-tight">{s}<span className="block text-[11px] font-normal text-muted">{x?.name ?? ''}</span></span>
          <span className="num text-[13px] font-semibold">{x ? price(x.priceUsd) : '—'}</span>
          <span className={`num w-16 text-right text-[13px] font-semibold ${x && x.change24h < 0 ? 'text-down' : 'text-up'}`}>{x ? fmtChange(x.change24h) : ''}</span></li>); })}
    </ul>);
}
