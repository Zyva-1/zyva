'use client';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { fmtCompact, fmtPrice, fmtUsd, pnlClass } from '@/lib/client/format';
import { Skeleton, TokenAvatar, ErrorNote } from '@/components/ui/bits';
import { PriceChart } from '@/components/token/PriceChart';
import { Ticket } from './Ticket';
import { PositionsPanel } from './Positions';
import { MarketList } from './MarketList';
import { DepositForm, EnableCard, WithdrawForm } from './Funds';
import { pct, type Account, type Market } from './types';

const LAST = 'zyva_perp_coin';

export function PerpsApp() {
  const [coin, setCoin] = useState('BTC');
  const [picker, setPicker] = useState(false);
  const [funds, setFunds] = useState<null | 'deposit' | 'withdraw'>(null);
  useEffect(() => { try { const c = localStorage.getItem(LAST); if (c) setCoin(c); } catch {} }, []);
  const pick = (c: string) => { setCoin(c); setPicker(false); try { localStorage.setItem(LAST, c); } catch {} };

  const mk = useQuery({ queryKey: ['perps-markets'], queryFn: () => api<{ items: Market[] }>('/perps/markets'), refetchInterval: 5_000, staleTime: 3_000 });
  const ac = useQuery({ queryKey: ['perps-account'], queryFn: () => api<Account>('/perps/account'), refetchInterval: 5_000, staleTime: 2_000 });
  const market = mk.data?.items.find((m) => m.coin === coin) ?? mk.data?.items[0];
  const acct = ac.data;

  if (acct && !acct.enabled) return <div className="card mx-auto max-w-md p-6 text-center"><h1 className="text-xl font-bold">Perps are coming soon</h1><p className="mt-2 text-sm text-muted">Trading with leverage is not switched on yet. Check back shortly.</p>
    {acct.missing && acct.missing.length > 0 && <div className="mt-4 rounded-2xl bg-white/[.05] p-3 text-left text-xs leading-relaxed text-slate-300"><b>Owner: finish setup.</b> Add {acct.missing.map((m) => <code key={m} className="mx-0.5 rounded bg-white/10 px-1">{m}</code>)} to <code className="rounded bg-white/10 px-1">.env.local</code>, then restart. Run <code className="rounded bg-white/10 px-1">npm run perps:secret</code> to make the secret.</div>}</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={() => setPicker(true)} className="flex items-center gap-2.5 rounded-2xl bg-white/[.06] px-3.5 py-2 text-left hover:bg-white/10" aria-label="Choose market">
          <TokenAvatar symbol={(market?.coin ?? coin).replace(/^k/, '')} size={32} />
          <span><span className="block text-lg font-bold leading-tight">{market?.coin ?? coin}-USD <span className="text-xs font-normal text-muted">Perp ▾</span></span></span>
        </button>
        {market && (
          <div className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-1 text-sm">
            <span className="num text-2xl font-extrabold">${fmtPrice(market.markPx)}</span>
            <span className={`num font-semibold ${market.change24h >= 0 ? 'text-up' : 'text-down'}`}>{pct(market.change24h)} <span className="text-xs font-normal text-muted">24h</span></span>
            <span className="hidden text-xs text-muted sm:inline">Funding <b className="num text-slate-200">{(market.fundingHourly * 100).toFixed(4)}%</b>/h</span>
            <span className="hidden text-xs text-muted md:inline">Open interest <b className="num text-slate-200">{fmtCompact(market.openInterestUsd)}</b></span>
            <span className="hidden text-xs text-muted md:inline">24h volume <b className="num text-slate-200">{fmtCompact(market.dayVolumeUsd)}</b></span>
          </div>
        )}
      </div>
      <ErrorNote error={ac.error ?? mk.error} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4 lg:order-1">
          <PriceChart perp={market?.coin ?? coin} compact />
          <div className="hidden lg:block">{acct?.stage === 'ready' || acct?.positions.length ? <PositionsPanel acct={acct} /> : null}</div>
        </div>

        <aside className="space-y-4 lg:order-2">
          {!acct || !market ? <Skeleton className="h-96 rounded-3xl" /> : (
            <>
              <div className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div><p className="text-xs text-muted">Perps account</p><p className="num text-2xl font-extrabold">{fmtUsd(acct.accountValue)}</p>
                    <p className="mt-0.5 text-xs text-muted">Available <b className="num text-slate-200">{fmtUsd(acct.withdrawable)}</b>{acct.positions.length > 0 && <> · PnL <b className={`num ${pnlClass(acct.unrealizedPnl)}`}>{fmtUsd(acct.unrealizedPnl, { sign: true })}</b></>}</p></div>
                  <div className="flex gap-1.5"><button onClick={() => setFunds(funds === 'deposit' ? null : 'deposit')} className="btn-ghost !px-3 !py-1.5 text-xs">Add</button>{acct.stage !== 'deposit' && <button onClick={() => setFunds(funds === 'withdraw' ? null : 'withdraw')} className="btn-ghost !px-3 !py-1.5 text-xs">Withdraw</button>}</div>
                </div>
                {funds && <div className="mt-4 border-t border-white/[.07] pt-4">{funds === 'deposit' ? <DepositForm acct={acct} onDone={() => setFunds(null)} /> : <WithdrawForm acct={acct} onDone={() => setFunds(null)} />}</div>}
              </div>

              {acct.stage === 'deposit' && !funds && (
                <div className="card p-4"><p className="mb-1 text-base font-bold">Step 1 of 2: add funds</p><p className="mb-4 text-sm text-muted">Perps use their own balance. Move USDC from your Zyva wallet to start. You can take it back out any time.</p><DepositForm acct={acct} /></div>)}
              {acct.stage === 'enable' && (
                <div className="card p-4"><p className="mb-1 text-base font-bold">Step 2 of 2: turn on trading</p><p className="mb-4 text-sm text-muted">A one-time approval so Zyva can place trades for you while your money stays in your account.</p><EnableCard acct={acct} /></div>)}
              {acct.stage === 'ready' && <div className="card p-4"><Ticket key={market.coin} market={market} acct={acct} /></div>}
            </>
          )}
        </aside>

        <div className="min-w-0 lg:hidden">{acct?.stage === 'ready' || acct?.positions.length ? <PositionsPanel acct={acct!} /> : null}</div>
      </div>

      <p className="text-center text-xs leading-relaxed text-muted">Perpetuals use leverage and can lose your entire margin quickly. Only trade money you can afford to lose. Trades are executed on Hyperliquid. Not financial advice.</p>

      {picker && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 p-0 sm:items-start sm:p-8" onClick={() => setPicker(false)}>
          <div className="w-full max-w-lg rounded-t-3xl border border-white/10 bg-panel p-4 sm:mt-16 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><p className="text-base font-bold">Markets</p><button onClick={() => setPicker(false)} className="text-sm text-muted">Close</button></div>
            <MarketList items={mk.data?.items ?? []} current={coin} onPick={pick} />
          </div>
        </div>
      )}
    </div>
  );
}
