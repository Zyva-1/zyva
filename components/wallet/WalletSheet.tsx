'use client';
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { useTrade } from '@/components/trade/store';
import { TradePanel } from '@/components/trade/TradePanel';
import { Spinner } from '@/components/ui/bits';
import { useSheet, swapMintOf } from '@/components/wallet/sheet-store';
import { WSOL_MINT } from '@/lib/solana/constants';
import { DepositCard } from '@/components/wallet/DepositCard';
import { WithdrawCard } from '@/components/wallet/WithdrawCard';
import { SwapCard } from '@/components/wallet/SwapCard';


/** Swap tab for a Solana coin or token: the normal trade panel (percent buttons, SOL or USDC) right inside the wallet pop-up. Opens on 'sell it for SOL (or USDC)'; the flip button switches to buying. */
function SellTab({ mint }: { mint: string }) {
  const info = useQuery({ queryKey: ['token', mint], queryFn: () => api<any>(`/tokens/${mint}`) });
  useEffect(() => { useTrade.getState().set({ side: 'sell', quoteAsset: mint === WSOL_MINT ? 'USDC' : 'SOL', amount: '', percent: null }); }, [mint]);
  const tk = info.data?.token;
  if (info.isLoading) return <div className="flex justify-center p-6"><Spinner /></div>;
  if (!tk) return <p className="rounded-xl border border-white/10 bg-white/[.04] p-4 text-sm">Could not load this token right now. Try again in a moment.</p>;
  return <TradePanel key={mint} mint={mint} symbol={tk.symbol} decimals={tk.decimals} blocked={tk.blocked} />;
}

/** Deposit / Withdraw pop-up. Slides up from the bottom on phones, centred card on desktop. Opened from anywhere in the app. */
export function WalletSheet() {
  const { kind, coin, open, close } = useSheet();
  useEffect(() => {
    if (!kind) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [kind, close]);
  if (!kind) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-label={kind === 'deposit' ? 'Deposit' : kind === 'swap' ? 'Cross-chain swap' : kind === 'sell' ? 'Swap' : 'Withdraw'}>
      <button aria-label="Close" className="absolute inset-0 cursor-default bg-black/70" onClick={close} />
      <div className="relative max-h-[90vh] w-full overflow-y-auto rounded-t-3xl border border-white/10 p-5 pb-8 shadow-2xl md:max-w-md md:rounded-3xl md:pb-5" style={{ backgroundColor: '#0a0f30' }}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 md:hidden" />
        <div className="mb-4 flex items-center justify-between">
          <div className="flex rounded-full bg-white/[.06] p-1" role="tablist">
            {((swapMintOf(coin?.symbol) ? ['sell', 'deposit', 'withdraw', 'swap'] : ['deposit', 'withdraw', 'swap']) as ('sell' | 'deposit' | 'withdraw' | 'swap')[]).map((k) => (
              <button key={k} role="tab" aria-selected={kind === k} onClick={() => open(k, coin)} className={`rounded-full px-3 py-1.5 text-[13px] font-semibold transition md:px-4 md:text-sm ${kind === k ? 'bg-brand text-bg' : 'text-muted hover:text-white'}`}>{k === 'swap' ? 'Cross-chain' : k === 'sell' ? 'Swap' : k[0].toUpperCase() + k.slice(1)}</button>))}
          </div>
          <button onClick={close} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-lg leading-none hover:bg-white/20">×</button>
        </div>
        {kind === 'sell' && swapMintOf(coin?.symbol) ? <SellTab mint={swapMintOf(coin?.symbol)!} /> : kind === 'deposit' ? <DepositCard key={coin?.symbol ?? 'any'} locked={coin} /> : kind === 'swap' ? <SwapCard /> : <WithdrawCard key={coin?.symbol ?? 'any'} locked={coin} />}
      </div>
    </div>
  );
}
