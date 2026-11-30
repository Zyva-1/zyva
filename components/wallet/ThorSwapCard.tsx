'use client';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useUser } from '@privy-io/react-auth';
import { useSignRawHash } from '@privy-io/react-auth/extended-chains';
import { api } from '@/lib/client/api';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import { useStepUp } from '@/components/wallet/useStepUp';
import { signingAccount } from '@/components/wallet/WithdrawCard';

const SELL = [['bitcoin', 'BTC', 'Bitcoin'], ['litecoin', 'LTC', 'Litecoin'], ['dogecoin', 'DOGE', 'Dogecoin'], ['xrp', 'XRP', 'XRP'], ['tron', 'TRX', 'Tron']] as const;
const BUY = [...SELL.map(([c, s, l]) => [c, s, `${s} (${l})`]), ['ethereum', 'ETH', 'ETH (Ethereum)'], ['ethereum', 'USDC', 'USDC (Ethereum)'], ['ethereum', 'USDT', 'USDT (Ethereum)'], ['base', 'ETH', 'ETH (Base)'], ['bsc', 'BNB', 'BNB (BNB Chain)'], ['avalanche', 'AVAX', 'AVAX (Avalanche)']] as const;
interface Q { id: string; fromSymbol: string; toSymbol: string; amount: string; expectedOut: number; minOut: number; feeUsd: number; slippageBps: number; etaSec: number; warning?: string; hashes: string[]; expiresAt: number }

/** Sells Bitcoin, Litecoin, Dogecoin, XRP or Tron for another coin, paid to your own Zyva wallet. */
export function ThorSwapCard({ startFrom }: { startFrom?: string } = {}) {
  const qc = useQueryClient();
  const { user } = useUser();
  const { signRawHash } = useSignRawHash();
  const stepUp = useStepUp();
  const [from, setFrom] = useState(startFrom ?? 'bitcoin:BTC'), [to, setTo] = useState('ethereum:USDC'), [amount, setAmount] = useState('');
  const [q, setQ] = useState<Q | null>(null), [done, setDone] = useState<string | null>(null);
  const [fc, fs] = from.split(':'), [tc, ts] = to.split(':');
  const acct = () => {
    const w: any[] = (user?.linkedAccounts ?? []).filter((a: any) => a.type === 'wallet');
    const mine = w.find((a) => a.chainType === (fc === 'xrp' ? 'xrpl' : fc === 'tron' ? 'tron' : 'bitcoin-segwit'));
    return fc === 'litecoin' || fc === 'dogecoin' ? mine : signingAccount(user, fc, mine?.address);
  };
  const quote = useMutation({ mutationFn: async () => {
    setDone(null); setQ(null);
    const a = acct(); if (!a) throw new Error('Your wallet for this network is not ready. Sign out and in again, then retry.');
    setQ(await api<Q>('/swap/thor/quote', { method: 'POST', body: JSON.stringify({ fromChain: fc, fromSymbol: fs, toChain: tc, toSymbol: ts, amount, publicKey: a.publicKey }) }));
  } });
  const send = useMutation({ mutationFn: async () => {
    if (!q) return; const a = acct(); if (!a) throw new Error('Wallet not ready');
    await stepUp();
    const signatures: string[] = [];
    for (const h of q.hashes) signatures.push((await signRawHash({ address: a.address, chainType: a.chainType, hash: `0x${h}` })).signature);
    const r = await api<{ txHash: string }>(`/swap/thor/${q.id}/broadcast`, { method: 'POST', body: JSON.stringify({ signatures }) });
    setDone(r.txHash); setQ(null); setAmount('');
    qc.invalidateQueries({ queryKey: ['balances'] }); qc.invalidateQueries({ queryKey: ['wallet-history'] });
  } });
  const sel = (v: string, set: (s: string) => void, rows: readonly (readonly string[])[], label: string) => (
    <div className="rounded-2xl bg-white/[.05] p-3"><span className="label">{label}</span>
      <select className="input mt-1 !py-2 text-sm" value={v} onChange={(e) => { set(e.target.value); setQ(null); }}>{rows.map(([c, s, l]) => <option key={c + s} value={`${c}:${s}`}>{l}</option>)}</select></div>);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); quote.mutate(); }}>
      {sel(from, setFrom, SELL.map(([c, s, l]) => [c, s, `${s} (${l})`]), 'You pay')}
      <input className="input num" inputMode="decimal" placeholder="Amount" value={amount} onChange={(e) => { setAmount(e.target.value.replace(/[^0-9.]/g, '')); setQ(null); }} required />
      {sel(to, setTo, BUY, 'You get')}
      <ErrorNote error={quote.error ?? send.error} />
      {q && (
        <div className="space-y-1 rounded-xl border border-white/10 bg-white/[.04] p-3 text-sm">
          <p>You get about <b>{q.expectedOut.toLocaleString('en', { maximumSignificantDigits: 6 })} {q.toSymbol}</b> <span className="text-muted">(at least {q.minOut.toLocaleString('en', { maximumSignificantDigits: 6 })})</span></p>
          <p className="text-xs text-muted">Zyva fee ${q.feeUsd.toFixed(2)} · about {Math.max(1, Math.round(q.etaSec / 60))} min · this quote is valid for a few minutes</p>
          {q.warning && <p className="text-xs text-yellow-300">{q.warning}</p>}
        </div>)}
      {done && <div role="status" className="rounded-xl border border-up/40 bg-up/10 p-3 text-sm text-up">Swap sent. The coins arrive in your wallet when it completes; it shows in your history.</div>}
      {q ? <button type="button" className="btn-primary w-full" disabled={send.isPending} onClick={() => send.mutate()}>{send.isPending ? <Spinner /> : 'Confirm swap'}</button>
         : <button className="btn-primary w-full" disabled={quote.isPending || !amount || (fc === tc && fs === ts)}>{quote.isPending ? <Spinner /> : 'Get quote'}</button>}
      <p className="text-[11px] text-muted">Swaps run on THORChain. Minimum $5. Please test with a small amount first. The coins you get are sent to your own Zyva wallet.</p>
    </form>);
}
