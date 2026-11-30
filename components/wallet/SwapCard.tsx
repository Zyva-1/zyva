'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSendTransaction } from '@privy-io/react-auth';
import { api } from '@/lib/client/api';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import { useStepUp } from '@/components/wallet/useStepUp';
import { DEMO } from '@/lib/client/demo';
import Link from 'next/link';
import { useSheet } from '@/components/wallet/sheet-store';
import { ThorSwapCard } from '@/components/wallet/ThorSwapCard';

interface Option { chain: string; label: string; symbol: string; decimals: number; address: string; id?: string }
interface Quote {
  fromChain: string; toChain: string; fromSymbol: string; toSymbol: string; fromAmount: string; toAmount: string; toAmountMin: string; toDecimals: number;
  usdIn: number; usdOut: number; feeUsd: number; gasUsd: number; tool: string; etaSec: number;
  tx: { chainId: number; to: string; data: string; value: string }; approval: { to: string; data: string } | null;
}
const EVM = new Set(['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'avalanche']);
const human = (raw: string, d: number) => (Number(raw) / 10 ** d).toLocaleString('en', { maximumSignificantDigits: 6 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function SwapCard() {
  // Opened from a coin: Bitcoin, Litecoin, Dogecoin, XRP and Tron start on the "Bitcoin, XRP, Tron" side; Ethereum-network coins on the other.
  const tapped = useSheet((s) => s.coin?.symbol);
  const THOR_CHAIN: Record<string, string> = { BTC: 'bitcoin', LTC: 'litecoin', DOGE: 'dogecoin', XRP: 'xrp', TRX: 'tron' };
  const [mode, setMode] = useState<'evm' | 'other'>(tapped && THOR_CHAIN[tapped] ? 'other' : 'evm');
  if (DEMO) return <p className="rounded-xl border border-white/10 bg-white/[.04] p-4 text-sm">Swaps are not available in the demo.</p>;
  return (
    <div className="space-y-3">
      <p className="rounded-xl bg-white/[.05] p-3 text-xs text-muted">Use this to <b className="text-white">move money to another blockchain</b> (Ethereum, Base, Bitcoin, Tron…). Each side has two parts: the <b className="text-white">network</b> it lives on, and the <b className="text-white">coin</b>. To sell a Solana token for SOL or swap SOL, USDT or memecoins, use <Link href="/trade" onClick={() => useSheet.getState().close()} className="font-semibold text-brand underline">Swap</Link> in the menu.</p>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[.05] p-1 text-sm">
        {([['evm', 'Ethereum networks'], ['other', 'Bitcoin, XRP, Tron…']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setMode(k)} className={`rounded-lg py-2 ${mode === k ? 'bg-white/10 font-semibold' : 'text-muted'}`}>{l}</button>)}
      </div>
      {mode === 'evm' ? <SwapReal /> : <ThorSwapCard startFrom={tapped && THOR_CHAIN[tapped] ? `${THOR_CHAIN[tapped]}:${tapped}` : undefined} />}
    </div>);
}

function SwapReal() {
  const qc = useQueryClient();
  const { sendTransaction } = useSendTransaction();
  const stepUp = useStepUp();
  const opts = useQuery({ queryKey: ['send-options'], queryFn: () => api<{ options: Option[] }>('/wallet/send-options'), staleTime: 60_000 });
  const all = (opts.data?.options ?? []).filter((o) => EVM.has(o.chain));
  const toAll = [...all, ...(opts.data?.options ?? []).filter((o) => o.chain === 'solana' && (o.symbol === 'SOL' || o.symbol === 'USDC') && !o.id)];
  const chains = [...new Map(all.map((o) => [o.chain, o.label])).entries()];
  const toChains = [...new Map(toAll.map((o) => [o.chain, o.label])).entries()];
  const [fromChain, setFromChain] = useState('ethereum'), [fromSymbol, setFromSymbol] = useState('ETH');
  const [toChain, setToChain] = useState('ethereum'), [toSymbol, setToSymbol] = useState('USDC');
  const [amount, setAmount] = useState('');
  const [q, setQ] = useState<Quote | null>(null);
  const [step, setStep] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const symbolsOn = (c: string, dest = false) => (dest ? toAll : all).filter((o) => o.chain === c).map((o) => o.symbol);
  const fromOpt = all.find((o) => o.chain === fromChain && o.symbol === fromSymbol);

  const getQuote = useMutation({
    mutationFn: async () => { setDone(null); setQ(null); setQ(await api<Quote>('/swap/quote', { method: 'POST', body: JSON.stringify({ fromChain, toChain, fromSymbol, toSymbol, amount }) })); },
  });
  const swap = useMutation({
    mutationFn: async () => {
      if (!q || !fromOpt) return;
      await stepUp();
      const wait = async (hash: string) => { for (let i = 0; i < 45; i++) { const r = await api<{ status: string }>(`/swap/tx-status?chain=${q.fromChain}&hash=${hash}`); if (r.status === 'confirmed') return; if (r.status === 'failed') throw new Error('The approval failed'); await sleep(2000); } throw new Error('The approval is taking too long. Try again in a minute.'); };
      if (q.approval) {
        setStep('Approving…');
        const a = await sendTransaction({ to: q.approval.to, data: q.approval.data, value: '0x0', chainId: q.tx.chainId }, { address: fromOpt.address });
        await wait(a.hash);
        // The price may have moved while approving: get a fresh route and send that.
        const fresh = await api<Quote>('/swap/quote', { method: 'POST', body: JSON.stringify({ fromChain, toChain, fromSymbol, toSymbol, amount }) });
        setQ(fresh);
        await send(fresh);
      } else await send(q);
    },
  });
  async function send(quote: Quote) {
    setStep('Swapping…');
    const { hash } = await sendTransaction({ to: quote.tx.to, data: quote.tx.data, value: quote.tx.value, chainId: quote.tx.chainId }, { address: fromOpt!.address });
    await api('/swap/record', { method: 'POST', body: JSON.stringify({ quote, txHash: hash }) });
    setStep(''); setDone(hash); setQ(null); setAmount('');
    qc.invalidateQueries({ queryKey: ['balances'] }); qc.invalidateQueries({ queryKey: ['wallet-history'] });
  }

  if (opts.isLoading) return <div className="flex justify-center p-6"><Spinner /></div>;
  if (opts.isError) return <div className="space-y-3 p-2"><ErrorNote error={opts.error} /><button type="button" className="btn-ghost w-full" onClick={() => opts.refetch()}>Try again</button></div>;
  const pick = (chain: string, symbol: string, setC: (v: string) => void, setS: (v: string) => void, label: string, dest = false) => (
    <div className="rounded-2xl bg-white/[.05] p-3">
      <span className="label">{label}</span>
      <div className="mt-1 flex gap-2">
        <label className="block min-w-0 flex-1 text-[10px] uppercase tracking-wide text-muted">Network (the blockchain)<select className="input mt-1 !py-2 text-sm normal-case tracking-normal text-white" value={chain} onChange={(e) => { setC(e.target.value); setS(symbolsOn(e.target.value, dest).includes(symbol) ? symbol : symbolsOn(e.target.value, dest)[0]); setQ(null); }}>{(dest ? toChains : chains).map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select></label>
        <label className="block min-w-0 flex-1 text-[10px] uppercase tracking-wide text-muted">Coin<select className="input mt-1 !py-2 text-sm normal-case tracking-normal text-white" value={symbol} onChange={(e) => { setS(e.target.value); setQ(null); }}>{symbolsOn(chain, dest).map((s) => <option key={s}>{s}</option>)}</select></label>
      </div>
    </div>);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); getQuote.mutate(); }}>
      {pick(fromChain, fromSymbol, setFromChain, setFromSymbol, 'You pay')}
      <input className="input num" inputMode="decimal" placeholder="Amount" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setQ(null); }} required />
      {pick(toChain, toSymbol, setToChain, setToSymbol, 'You get', true)}
      {fromChain !== toChain && <p className="text-[11px] text-muted">This moves your money to another network. It can take a few minutes.</p>}
      <ErrorNote error={getQuote.error ?? swap.error} />
      {q && (
        <div className="space-y-1 rounded-xl border border-white/10 bg-white/[.04] p-3 text-sm">
          <p>You get about <b>{human(q.toAmount, q.toDecimals)} {q.toSymbol}</b> <span className="text-muted">(at least {human(q.toAmountMin, q.toDecimals)})</span></p>
          <p className="text-xs text-muted">Zyva fee ${q.feeUsd.toFixed(2)} · network fee about ${q.gasUsd.toFixed(2)} · via {q.tool}{q.etaSec ? ` · about ${Math.max(1, Math.round(q.etaSec / 60))} min` : ''}</p>
          {q.approval && <p className="text-xs text-yellow-300">Your wallet will first ask you to allow this swap to use your {q.fromSymbol}.</p>}
        </div>)}
      {done && <div role="status" className="rounded-xl border border-up/40 bg-up/10 p-3 text-sm text-up">Swap sent. It will show in your history once it completes.</div>}
      {q
        ? <button type="button" className="btn-primary w-full" disabled={swap.isPending} onClick={() => swap.mutate()}>{swap.isPending ? <><Spinner /> {step || 'Working…'}</> : 'Confirm swap'}</button>
        : <button className="btn-primary w-full" disabled={getQuote.isPending || !amount}>{getQuote.isPending ? <Spinner /> : 'Get quote'}</button>}
      <p className="text-[11px] text-muted">Swaps on Ethereum-style networks. To trade Solana tokens use the Swap page; you can also swap into SOL or USDC on Solana from here. Minimum $5.</p>
    </form>
  );
}
