'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { fmtPct, fmtUsd, pnlClass } from '@/lib/client/format';
import { Empty, ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { Icon } from '@/components/ui/Icon';
import { useHideBalances } from '@/lib/client/privacy-store';
import { useSheet, openCoin } from '@/components/wallet/sheet-store';
import { useSwapSheet } from '@/components/trade/swap-sheet-store';
import { useAssets, type Asset } from '@/components/home/use-assets';
import { EvmHoldings } from '@/components/home/EvmHoldings';

/** Every coin and token the user holds, each with its own actions (buy, sell, swap, deposit, withdraw). */
export default function Assets() {
  const router = useRouter();
  const { hidden, hydrate } = useHideBalances();
  useEffect(hydrate, [hydrate]);
  const { assets, isLoading, error, totalUsd } = useAssets();
  const m = (v: string) => (hidden ? '••••' : v);
  const act = 'chip justify-center !py-1.5 text-xs';
  const Actions = ({ a }: { a: Asset }) => (
    <div className="mt-2 grid grid-cols-4 gap-2">
      {a.kind === 'token'
        ? <><button className={act} onClick={() => useSwapSheet.getState().open(a.mint!, 'buy')}>Buy</button>
            <button className={act} onClick={() => useSwapSheet.getState().open(a.mint!, 'sell')}>Sell</button></>
        : <><button className={act} onClick={() => openCoin(a.sheet)}>Swap</button>
            <span />{/* keeps the Deposit / Withdraw buttons in the same columns on every row */}</>}
      <button className={act} onClick={() => useSheet.getState().open('deposit', a.sheet)}>Deposit</button>
      <button className={act} onClick={() => useSheet.getState().open('withdraw', a.sheet)}>Withdraw</button>
    </div>);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="relative flex items-center justify-center py-1">
        <button type="button" onClick={() => (history.length > 1 ? router.back() : router.push('/home'))} aria-label="Back" className="absolute left-0 flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10"><Icon name="arrowLeft" size={20} /></button>
        <h1 className="text-lg font-bold">Your assets</h1>
      </div>
      {isLoading ? <Skeleton className="h-64 rounded-3xl" /> : error ? <ErrorNote error={error} /> : assets.length === 0
        ? <Empty title="Nothing here yet" hint="Deposit SOL or USDC, then buy your first token." />
        : (<>
            <p className="text-center text-sm text-muted">Total <span className="num font-semibold text-white">{m(fmtUsd(totalUsd))}</span></p>
            <ul className="space-y-3">
              {assets.map((a) => (
                <li key={a.key} className="card p-3">
                  {(() => {
                    const body = (<>
                      <TokenAvatar src={a.logo} symbol={a.symbol} size={44} />
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{a.symbol}</span><span className="num block truncate text-xs text-muted">{m(a.amountText)}</span></span>
                      <span className="text-right"><span className="num block font-semibold">{m(fmtUsd(a.usd))}</span><span className={`num block text-xs font-semibold ${pnlClass(a.ch)}`}>{a.ch == null ? '—' : fmtPct(a.ch)}</span></span></>);
                    return a.mint ? <Link href={`/trade/${a.mint}`} className="flex items-center gap-3 rounded-xl hover:bg-white/[.04]">{body}</Link> : <div className="flex items-center gap-3">{body}</div>;
                  })()}
                  <Actions a={a} />
                </li>))}
            </ul>
          </>)}
      <EvmHoldings hidden={hidden} />
    </div>
  );
}
