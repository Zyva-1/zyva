'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSendTransaction } from '@privy-io/react-auth';
import { api } from '@/lib/client/api';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import { useStepUp } from '@/components/wallet/useStepUp';

interface Option { chain: string; symbol: string; decimals: number; address: string }
interface Quote {
  fromChain: string; toChain: string; fromSymbol: string; toSymbol: string; fromToken?: string; toToken?: string; fromAmount: string; toAmount: string; toAmountMin: string; toDecimals: number;
  usdIn: number; usdOut: number; feeUsd: number; gasUsd: number; tool: string; etaSec: number;
  tx: { chainId: number; to: string; data: string; value: string }; approval: { to: string; data: string } | null;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Exact decimal text for a raw amount (no rounding through floating point). */
const unitsText = (raw: bigint, d: number) => { const s = raw.toString().padStart(d + 1, '0'); const w = s.slice(0, s.length - d), f = s.slice(s.length - d).replace(/0+$/, ''); return f ? `${w}.${f}` : w; };
const human = (raw: string, d: number) => (Number(raw) / 10 ** d).toLocaleString('en', { maximumSignificantDigits: 6 });
const SLIPPAGE = [0.01, 0.03, 0.05, 0.1];

/** Buy or sell one coin on Base, Ethereum or BNB Chain. Same safe flow as swaps: your PIN, a wallet check, then the wallet signs. Zyva never holds your keys. */
export function EvmTradePanel({ chain, address, symbol, priceUsd, chainName, buyBlocked }: { chain: string; address: string; symbol: string; priceUsd: number; chainName: string; buyBlocked: string | null }) {
  const qc = useQueryClient();
  const { sendTransaction } = useSendTransaction();
  const stepUp = useStepUp();
  const [side, setSide] = useState<'buy' | 'sell'>(buyBlocked ? 'sell' : 'buy');
  const [coin, setCoin] = useState('');          // the coin you pay with (buy) or receive (sell)
  const [amount, setAmount] = useState('');
  const [slip, setSlip] = useState(0.05);
  const [q, setQ] = useState<Quote | null>(null);
  const [step, setStep] = useState('');
  const [done, setDone] = useState<string | null>(null);

  const opts = useQuery({ queryKey: ['send-options'], queryFn: () => api<{ options: Option[] }>('/wallet/send-options'), staleTime: 60_000 });
  const bal = useQuery({ queryKey: ['evm-bal', chain, address], queryFn: () => api<any>(`/evm/balance/${chain}/${address}`), refetchInterval: 15_000, retry: false });
  const coins = (opts.data?.options ?? []).filter((o) => o.chain === chain);
  const pay = coins.find((o) => o.symbol === coin) ?? coins[0];
  const native = bal.data?.nativeSymbol as string | undefined;
  const tokenRaw = bal.data ? BigInt(bal.data.tokenRaw) : 0n;
  const dec: number = bal.data?.decimals ?? 18;
  const nativeText = bal.data ? Number(unitsText(BigInt(bal.data.nativeRaw), 18)).toLocaleString('en', { maximumSignificantDigits: 5 }) : '…';
  const reset = () => { setQ(null); setDone(null); };

  const body = () => ({ fromChain: chain, toChain: chain, fromSymbol: side === 'buy' ? pay!.symbol : address, toSymbol: side === 'buy' ? address : pay!.symbol, amount, slippage: slip });
  const getQuote = useMutation({ mutationFn: async () => { reset(); setQ(await api<Quote>('/swap/quote', { method: 'POST', body: JSON.stringify(body()) })); } });
  const send = async (quote: Quote) => {
    setStep(side === 'buy' ? 'Buying…' : 'Selling…');
    const { hash } = await sendTransaction({ to: quote.tx.to, data: quote.tx.data, value: quote.tx.value, chainId: quote.tx.chainId }, { address: bal.data.wallet });
    await api('/swap/record', { method: 'POST', body: JSON.stringify({ quote, txHash: hash }) });
    setStep(''); setDone(hash); setQ(null); setAmount('');
    for (const k of ['balances', 'wallet-history', 'evm-holdings', 'evm-bal']) qc.invalidateQueries({ queryKey: [k] });
  };
  const trade = useMutation({
    mutationFn: async () => {
      if (!q || !bal.data) return;
      await stepUp();
      if (q.approval) {
        setStep('Allowing the trade…');
        const a = await sendTransaction({ to: q.approval.to, data: q.approval.data, value: '0x0', chainId: q.tx.chainId }, { address: bal.data.wallet });
        let ok = false;
        for (let i = 0; i < 45 && !ok; i++) { const r = await api<{ status: string }>(`/swap/tx-status?chain=${chain}&hash=${a.hash}`); if (r.status === 'failed') throw new Error('The approval did not go through. Nothing was spent. Please try again.'); ok = r.status === 'confirmed'; if (!ok) await sleep(2000); }
        if (!ok) throw new Error('This is taking too long. Check again in a minute.');
        const fresh = await api<Quote>('/swap/quote', { method: 'POST', body: JSON.stringify(body()) });   // the price may have moved while approving
        setQ(fresh); await send(fresh);
      } else await send(q);
    },
    onError: () => setStep(''),
  });

  const pct = (p: number) => { reset(); setAmount(unitsText(tokenRaw * BigInt(p) / 100n, dec)); };
  const lowFee = side === 'buy' && bal.data && native && BigInt(bal.data.nativeRaw) === 0n;

  return (
    <div className="card space-y-3 p-4">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/[.05] p-1 text-sm font-semibold">
        {(['buy', 'sell'] as const).map((s) => <button key={s} type="button" onClick={() => { setSide(s); setAmount(''); reset(); }} className={`rounded-lg py-2 capitalize ${side === s ? (s === 'buy' ? 'bg-up/20 text-up' : 'bg-down/20 text-down') : 'text-muted'}`}>{s}</button>)}
      </div>
      {side === 'buy' && buyBlocked
        ? <p role="alert" className="rounded-xl border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">{buyBlocked}</p>
        : (<form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (pay) getQuote.mutate(); }}>
            <label className="block text-xs text-muted">{side === 'buy' ? 'Pay with' : 'Get paid in'}
              <select className="input mt-1" value={pay?.symbol ?? ''} onChange={(e) => { setCoin(e.target.value); reset(); }}>{coins.map((o) => <option key={o.symbol}>{o.symbol}</option>)}</select>
            </label>
            <label className="block text-xs text-muted">{side === 'buy' ? `Amount of ${pay?.symbol ?? ''} to spend` : `Amount of ${symbol} to sell`}
              <input className="input num mt-1" inputMode="decimal" placeholder="0.0" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); reset(); }} required />
            </label>
            {side === 'sell' && <div className="grid grid-cols-4 gap-2">{[25, 50, 75, 100].map((p) => <button key={p} type="button" className="chip justify-center !py-1.5 text-xs" onClick={() => pct(p)}>{p}%</button>)}</div>}
            <p className="text-xs text-muted">{side === 'sell' ? <>You hold <b className="text-white">{bal.isLoading ? '…' : Number(unitsText(tokenRaw, dec)).toLocaleString('en', { maximumSignificantDigits: 8 })} {symbol}</b></> : <>You have <b className="text-white">{nativeText} {native}</b> on {chainName}</>}</p>
            {lowFee && <p className="rounded-xl bg-yellow-500/10 px-3 py-2 text-xs text-yellow-300">You have no {native} on {chainName}. You need a little {native} to pay the network fee. Deposit some from your Wallet first.</p>}
            <div className="flex items-center gap-2 text-xs text-muted">Price can move by up to
              {SLIPPAGE.map((s) => <button key={s} type="button" onClick={() => { setSlip(s); reset(); }} className={`rounded-full px-2.5 py-1 ${slip === s ? 'bg-white/15 font-semibold text-white' : 'bg-white/[.05]'}`}>{s * 100}%</button>)}
            </div>
            <ErrorNote error={getQuote.error ?? trade.error} />
            {q && (
              <div className="space-y-1 rounded-xl border border-white/10 bg-white/[.04] p-3 text-sm">
                <p>You get about <b>{human(q.toAmount, q.toDecimals)} {q.toSymbol}</b> <span className="text-muted">(at least {human(q.toAmountMin, q.toDecimals)})</span></p>
                <p className="text-xs text-muted">Zyva fee ${q.feeUsd.toFixed(2)} · network fee about ${q.gasUsd.toFixed(2)} · via {q.tool}</p>
                {q.approval && <p className="text-xs text-yellow-300">Your wallet will first ask you to allow this trade to use your {q.fromSymbol}.</p>}
              </div>)}
            {done && <div role="status" className="rounded-xl border border-up/40 bg-up/10 p-3 text-sm text-up">Sent. It will show in your history once it completes, usually within a minute.</div>}
            {q
              ? <button type="button" className={`${side === 'buy' ? 'btn-up' : 'btn-down'} w-full`} disabled={trade.isPending} onClick={() => trade.mutate()}>{trade.isPending ? <><Spinner /> {step || 'Working…'}</> : `Confirm ${side}`}</button>
              : <button className="btn-primary w-full" disabled={getQuote.isPending || !amount || !pay}>{getQuote.isPending ? <Spinner /> : 'Get quote'}</button>}
            <p className="text-[11px] text-muted">Minimum $5. About ${priceUsd < 1 ? priceUsd.toPrecision(3) : priceUsd.toFixed(2)} per {symbol}. You will enter your PIN before anything is sent.</p>
          </form>)}
    </div>
  );
}
