'use client';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { explorerTx, fmtCompact, fmtPct, fmtPrice, fmtUsd, pnlClass, short, timeAgo } from '@/lib/client/format';

const amt = (n: number) => (!Number.isFinite(n) ? '—' : Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 }).format(n));
const RANGES = [['m5', '5M'], ['h1', '1H'], ['h6', '6H'], ['h24', '24H']] as const;

/** DexScreener-style stats: price, liquidity, market cap, change per window, and buy/sell activity. */
export function MarketStats({ m }: { m: any }) {
  const tile = (k: string, v: React.ReactNode) => <div key={k} className="rounded-xl bg-white/[.05] px-3 py-2 text-center"><p className="text-[10px] font-semibold uppercase text-muted">{k}</p><p className="num mt-0.5 text-sm font-bold">{v}</p></div>;
  const t24 = m.txns?.h24 ?? { buys: 0, sells: 0 };
  const total = t24.buys + t24.sells;
  const buyPct = total ? (t24.buys / total) * 100 : 50;
  const links = m.links ?? {};
  return (
    <div className="card space-y-3 p-4">
      <div className="grid grid-cols-2 gap-2">
        {tile('Price USD', fmtPrice(m.priceUsd))}
        {tile('Price SOL', m.priceNative ? `${Number(m.priceNative).toPrecision(4)} SOL` : '—')}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {tile('Liquidity', fmtCompact(m.liquidityUsd))}
        {tile('FDV', fmtCompact(m.fdv))}
        {tile('Mkt cap', fmtCompact(m.marketCap ?? m.fdv))}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {RANGES.map(([k, label]) => tile(label, <span className={pnlClass(m.change?.[k])}>{fmtPct(m.change?.[k])}</span>))}
      </div>
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div><p className="text-muted">TXNS</p><p className="num text-base font-bold">{total.toLocaleString()}</p></div>
        <div>
          <div className="flex justify-between"><span className="text-muted">BUYS <b className="num text-white">{t24.buys.toLocaleString()}</b></span><span className="text-muted">SELLS <b className="num text-white">{t24.sells.toLocaleString()}</b></span></div>
          <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-down"><div className="bg-up" style={{ width: `${buyPct}%` }} /></div>
        </div>
        <div><p className="text-muted">VOLUME 24H</p><p className="num text-base font-bold">{fmtCompact(m.volume?.h24 ?? m.volume24h)}</p></div>
        <div><p className="text-muted">DEX</p><p className="text-base font-bold capitalize">{m.dex}</p></div>
      </div>
      {(links.websites?.length > 0 || links.twitter || links.telegram) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {links.websites?.[0] && <a href={links.websites[0]} target="_blank" rel="noopener noreferrer" className="btn-ghost !px-3 !py-1.5 text-xs">Website</a>}
          {links.twitter && <a href={links.twitter} target="_blank" rel="noopener noreferrer" className="btn-ghost !px-3 !py-1.5 text-xs">Twitter</a>}
          {links.telegram && <a href={links.telegram} target="_blank" rel="noopener noreferrer" className="btn-ghost !px-3 !py-1.5 text-xs">Telegram</a>}
        </div>)}
    </div>
  );
}

/** Live on-chain swaps for this token's main pool. */
export function LiveTrades({ mint, symbol }: { mint: string; symbol: string }) {
  const { data, isLoading } = useQuery({ queryKey: ['swaps', mint], queryFn: () => api<{ items: any[] }>(`/tokens/${mint}/swaps`), refetchInterval: 8_000, retry: false });
  const items = data?.items ?? [];
  return (
    <div className="card p-4">
      <h2 className="mb-2 text-sm font-semibold">Live trades</h2>
      {isLoading ? <p className="py-6 text-center text-sm text-muted">Loading trades…</p>
        : !items.length ? <p className="py-6 text-center text-sm text-muted">No recent trades to show.</p>
        : (
          <div className="max-h-[360px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-panel text-left text-muted"><tr><th className="py-2 font-semibold">Time</th><th className="font-semibold">Type</th><th className="text-right font-semibold">USD</th><th className="text-right font-semibold">{symbol}</th><th className="text-right font-semibold">Price</th><th className="text-right font-semibold">Trader</th><th /></tr></thead>
              <tbody className="divide-y divide-white/[.05]">
                {items.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 text-muted">{timeAgo(t.time)} ago</td>
                    <td className={t.side === 'buy' ? 'font-semibold text-up' : 'font-semibold text-down'}>{t.side === 'buy' ? 'Buy' : 'Sell'}</td>
                    <td className={`num text-right ${t.side === 'buy' ? 'text-up' : 'text-down'}`}>{fmtUsd(t.usd)}</td>
                    <td className="num text-right">{amt(t.tokenAmount)}</td>
                    <td className="num text-right">{fmtPrice(t.priceUsd)}</td>
                    <td className="num text-right text-muted">{t.trader ? short(t.trader) : '—'}</td>
                    <td className="pl-2 text-right"><a href={explorerTx(t.tx)} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-white" aria-label="View transaction">↗</a></td>
                  </tr>))}
              </tbody>
            </table>
          </div>)}
    </div>
  );
}
