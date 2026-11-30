'use client';
import { useSheet } from '@/components/wallet/sheet-store';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSignTransaction, useWallets } from '@privy-io/react-auth/solana';
import { useSendTransaction, useUser } from '@privy-io/react-auth';
import { useSignRawHash } from '@privy-io/react-auth/extended-chains';
import { api, idemKey } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { explorerTx } from '@/lib/client/format';
import { ErrorNote, Spinner, TokenAvatar } from '@/components/ui/bits';
import { useStepUp } from '@/components/wallet/useStepUp';
import type { SheetCoin } from '@/components/wallet/sheet-store';
import { DEMO } from '@/lib/client/demo';
import { COINS } from '@/lib/wallet/assets';

const b64ToBytes = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const bytesToB64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

interface Option { chain: string; label: string; symbol: string; decimals: number; address: string; memoLabel?: string; id?: string }

/** The Privy wallet whose key signs for a chain. Litecoin and Dogecoin use the Bitcoin key; Cardano uses the TON, Sui or Aptos key (same order the address was derived from). */
export function signingAccount(user: any, chain: string, address: string) {
  const wallets = (user?.linkedAccounts ?? []).filter((a: any) => a.type === 'wallet');
  if (chain === 'litecoin' || chain === 'dogecoin') return wallets.find((a: any) => a.chainType === 'bitcoin-segwit');
  if (chain === 'cardano') return ['ton', 'sui', 'aptos'].map((t) => wallets.find((a: any) => a.chainType === t && a.publicKey)).find(Boolean);
  return wallets.find((a: any) => a.address === address);
}
interface Signers { wallets?: any[]; walletsReady?: boolean; signTransaction?: any; sendTransaction?: any; signRawHash?: any; user?: any }

export function WithdrawCard({ locked }: { locked?: SheetCoin | null }) { return DEMO ? <WithdrawForm demo locked={locked} /> : <WithdrawReal locked={locked} />; }
function WithdrawReal({ locked }: { locked?: SheetCoin | null }) {
  const { wallets, ready: walletsReady } = useWallets();
  const { signTransaction } = useSignTransaction();
  const { sendTransaction } = useSendTransaction();
  const { signRawHash } = useSignRawHash();
  const { user } = useUser();
  const stepUp = useStepUp();
  return <WithdrawForm signers={{ wallets, walletsReady, signTransaction, sendTransaction, signRawHash, user }} stepUp={stepUp} locked={locked} />;
}

const EVM_CHAINS = new Set(['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'bsc', 'avalanche']);
const PLACEHOLDER: Record<string, string> = { solana: 'Solana address', bitcoin: 'bc1… address', litecoin: 'ltc1… or L… address', dogecoin: 'D… address', tron: 'T… address', sui: '0x… address', aptos: '0x… address', xrp: 'r… address', ton: 'UQ… or EQ… address', cardano: 'addr1… address', ethereum: '0x… address' };

function WithdrawForm({ demo, signers, stepUp, locked }: { demo?: boolean; signers?: Signers; stepUp?: () => Promise<void>; locked?: SheetCoin | null }) {
  const { me } = useAuth();
  const qc = useQueryClient();
  const opts = useQuery({ queryKey: ['send-options'], queryFn: () => api<{ options: Option[] }>('/wallet/send-options'), enabled: !demo, staleTime: 60_000 });
  const all: Option[] = useMemo(() => demo
    ? [{ chain: 'solana', label: 'Solana', symbol: 'SOL', decimals: 9, address: '' }, { chain: 'solana', label: 'Solana', symbol: 'USDC', decimals: 6, address: '' }, { chain: 'solana', label: 'Solana', symbol: 'USDT', decimals: 6, address: '' }]
    : opts.data?.options ?? [], [demo, opts.data]);

  const symbols = useMemo(() => [...new Set(all.map((o) => o.symbol))], [all]);
  // Opens on USDT (what most people send); "Other coin" reveals the rest.
  const [picked, setPicked] = useState<string | null>(null);
  const [moreCoins, setMoreCoins] = useState(false);
  const [coinQ, setCoinQ] = useState('');
  // a holding row hands us the token's mint address; the send list knows it by symbol, so match on either
  const lockedOpt = locked ? all.find((o) => o.id === locked.symbol || o.symbol === locked.symbol) : undefined;
  const lockedMint = locked && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(locked.symbol) ? locked.symbol : null;
  const symbol = picked ?? lockedOpt?.symbol ?? locked?.symbol ?? (symbols.includes('USDT') ? 'USDT' : symbols[0] ?? 'SOL');
  const setSymbol = (a: string) => { setPicked(a); setMoreCoins(false); setCoinQ(''); };
  const nameOf = (sy: string) => COINS.find((c) => c.symbol === sy)?.name ?? sy;
  const [chain, setChain] = useState<string>('');
  const [amount, setAmount] = useState('');
  const [to, setTo] = useState('');
  const [memo, setMemo] = useState('');
  const signersRef = useRef(signers); signersRef.current = signers; // always the latest (the wallet may finish loading while we wait)
  const [result, setResult] = useState<{ kind: 'held' | 'sent'; text: string; href?: string } | null>(null);

  const networks = all.filter((o) => o.symbol === symbol).sort((a, b) => Number(b.chain === 'solana') - Number(a.chain === 'solana')); // Solana first
  useEffect(() => { if (!networks.find((n) => n.chain === chain)) setChain(networks[0]?.chain ?? ''); }, [symbol, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = networks.find((n) => n.chain === chain);

  // Sending to another network than where the coin is: show what arrives and what it costs before the user confirms.
  const addrOk = EVM_CHAINS.has(chain) ? /^0x[0-9a-fA-F]{40}$/.test(to.trim()) : false;
  const prev = useQuery({
    queryKey: ['bridge-quote', chain, symbol, amount, to.trim()],
    queryFn: () => api<any>('/wallet/withdrawals/bridge-quote', { method: 'POST', body: JSON.stringify({ chain, asset: symbol, amount, toAddress: to.trim() }) }),
    enabled: !demo && addrOk && Number(amount) > 0, retry: false, staleTime: 20_000,
  });
  const bq = prev.data?.bridge ? prev.data : null;
  const arrives = bq ? String(Number((Number(bq.toAmount) / 10 ** bq.toDecimals).toFixed(4))) : '';

  const m = useMutation({
    mutationFn: async () => {
      if (!sel) throw new Error('Choose a coin and network');
      setResult(null);
      if (!demo) await stepUp!();                                            // 2FA / confirmation
      const acct = sel.chain === 'solana' || EVM_CHAINS.has(sel.chain) ? null : signingAccount(signers?.user, sel.chain, sel.address);
      if (!demo && sel.chain !== 'solana' && !EVM_CHAINS.has(sel.chain) && !acct) throw new Error('Your wallet for this network is not ready. Sign out and in again, then retry.');
      const w = await api<any>('/wallet/withdrawals', { method: 'POST', body: JSON.stringify({ chain: sel.chain, asset: sel.id ?? sel.symbol, amount, toAddress: to.trim(), publicKey: acct?.publicKey, memo: memo.trim() || undefined }), idempotent: idemKey() });
      if (w.status === 'held') { setResult({ kind: 'held', text: `${w.message} Releases ${new Date(w.releaseAt).toLocaleString()}.` }); return; }
      let href: string | undefined;
      if (sel.chain === 'solana' || w.unsignedTx) {
        // Privy loads the wallet a moment after sign-in: wait for it, then use the one that matches (or the only one there is).
        for (let i = 0; i < 20 && !signersRef.current?.walletsReady && !signersRef.current?.wallets?.length; i++) await new Promise((r) => setTimeout(r, 250));
        const list = signersRef.current?.wallets ?? [];
        const wallet = list.find((x) => x.address === me?.wallet_address) ?? (list.length === 1 ? list[0] : undefined);
        if (!wallet) throw new Error('Your wallet is still loading. Wait a few seconds and press Withdraw again. If it keeps happening, sign out and back in.');
        // The user signs this one themselves (withdrawals are outside the trading session policy).
        const { signedTransaction } = await signers!.signTransaction({ transaction: b64ToBytes(w.unsignedTx), wallet });
        const sent = await api<any>(`/wallet/withdrawals/${w.id}/broadcast`, { method: 'POST', body: JSON.stringify({ signedTx: bytesToB64(signedTransaction) }) });
        href = explorerTx(sent.txHash);
      } else if (w.txRequest?.chainId) {
        // Ethereum-style networks: the wallet signs and sends; we then check on chain that it is exactly this withdrawal.
        const { hash } = await signers!.sendTransaction({ to: w.txRequest.to, value: w.txRequest.value, data: w.txRequest.data, chainId: w.txRequest.chainId }, { address: sel.address });
        const sent = await api<any>(`/wallet/withdrawals/${w.id}/confirm`, { method: 'POST', body: JSON.stringify({ txHash: hash }) });
        href = sent.explorer;
      } else {
        // Bitcoin, Litecoin, Dogecoin, Tron, ...: we prepare the digest(s), the wallet signs them, we assemble and broadcast.
        const plan = w.txRequest;
        const signatures: string[] = [];
        for (const h of plan.hashes as string[]) signatures.push((await signers!.signRawHash({ address: acct.address, chainType: acct.chainType, hash: `0x${h}` })).signature);
        const sent = await api<any>(`/wallet/withdrawals/${w.id}/broadcast`, { method: 'POST', body: JSON.stringify({ signatures, publicKey: acct.publicKey }) });
        href = sent.explorer;
      }
      setResult({ kind: 'sent', text: w.bridge ? `Sent. It usually arrives in about ${Math.max(1, Math.round((w.bridge.etaSec || 120) / 60))} min.` : 'Withdrawal submitted.', href });
      setAmount(''); setTo(''); setMemo('');
      qc.invalidateQueries({ queryKey: ['portfolio'] }); qc.invalidateQueries({ queryKey: ['wallet-history'] }); qc.invalidateQueries({ queryKey: ['balances'] });
    },
  });

  if (!demo && opts.isLoading) return <div className="flex justify-center p-6"><Spinner /></div>;
  if (locked && !lockedOpt) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-2xl bg-white/[.05] p-3">
          <TokenAvatar src={locked.logo} symbol={lockedMint ? locked.name : locked.symbol} size={40} />
          <span><span className="block font-semibold">{locked.name}</span><span className="block text-xs text-muted">Withdraw</span></span>
        </div>
        <p className="rounded-xl border border-white/10 bg-white/[.04] p-4 text-sm">{locked.name} cannot be sent to another address from Zyva yet. You can sell it for SOL (or USDC) and send that instead.</p>
        {lockedMint && <button type="button" onClick={() => useSheet.getState().open('sell', locked)} className="btn-primary w-full !py-3 text-sm">Sell {locked.name} for SOL</button>}
      </div>);
  }
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <div>
        <span className="label">1. Coin to send</span>
        {locked
          ? <><div className="mt-1 flex items-center gap-3 rounded-2xl bg-white/[.05] p-3"><TokenAvatar src={locked.logo} symbol={lockedMint ? locked.name : locked.symbol} size={36} /><span><span className="block font-semibold">{lockedMint ? locked.name : locked.symbol}</span><span className="block text-xs text-muted">{locked.name}</span></span></div>{lockedMint && <button type="button" onClick={() => useSheet.getState().open('sell', locked)} className="mt-2 w-full rounded-xl border border-white/10 bg-white/[.04] px-3 py-2 text-left text-xs hover:bg-white/[.08]">Want SOL instead of sending it out? <b className="text-brand">Sell {locked.name} for SOL →</b></button>}</>
          : (
            <div className="mt-1">
              <button type="button" onClick={() => setMoreCoins((v) => !v)} aria-expanded={moreCoins} className="flex w-full items-center gap-3 rounded-2xl bg-white/[.05] p-3 text-left">
                <TokenAvatar symbol={symbol} size={36} />
                <span className="min-w-0 flex-1"><span className="block font-semibold">{symbol}</span><span className="block truncate text-xs text-muted">{nameOf(symbol)}</span></span>
                <span className="text-xs font-semibold text-brand">{moreCoins ? 'Close' : 'Change'}</span>
              </button>
              {moreCoins && (
                <div className="mt-2 space-y-2 rounded-2xl border border-white/10 bg-white/[.03] p-2">
                  <input className="input !py-2 text-sm" placeholder="Search coin" value={coinQ} onChange={(e) => setCoinQ(e.target.value)} autoFocus />
                  <ul className="max-h-48 space-y-0.5 overflow-y-auto">
                    {symbols.filter((a) => `${a} ${nameOf(a)}`.toLowerCase().includes(coinQ.trim().toLowerCase())).map((a) => (
                      <li key={a}><button type="button" onClick={() => setSymbol(a)} className={`flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-white/[.06] ${a === symbol ? 'bg-white/[.08]' : ''}`}>
                        <TokenAvatar symbol={a} size={28} /><span className="text-sm font-semibold">{a}</span><span className="truncate text-xs text-muted">{nameOf(a)}</span>
                      </button></li>))}
                  </ul>
                </div>)}
            </div>)}
      </div>
      <div>
        <label className="label" htmlFor="wn">2. Network the receiver uses</label>
        {networks.length > 1 ? (
          <select id="wn" className="input mt-1" value={chain} onChange={(e) => setChain(e.target.value)}>
            {networks.map((n) => <option key={n.chain} value={n.chain}>{n.label}{n.chain === 'solana' ? ' (instant, no extra fee)' : ''}</option>)}
          </select>)
          : <p className="input mt-1 !bg-white/[.03]">{networks[0]?.label ?? '…'}</p>}
        <p className="mt-1 text-xs text-muted">{sel ? `The address you send to must accept ${symbol} on ${sel.label}.` : ''}{sel && sel.chain !== 'solana' ? ' Your coins are on Solana, so Zyva moves them across for a small fee.' : ''}</p>
      </div>
      <div><label className="label" htmlFor="wa">3. Amount</label><input id="wa" className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.0" required /></div>
      <div><label className="label" htmlFor="wt">4. Send to ({sel?.label ?? 'network'} address)</label><input id="wt" className="input font-mono text-xs" value={to} onChange={(e) => setTo(e.target.value)} placeholder={PLACEHOLDER[chain] ?? 'Paste destination address'} required /></div>
      {sel?.memoLabel && <div><label className="label" htmlFor="wm">{sel.memoLabel}</label><input id="wm" className="input text-xs" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Leave empty if you are not sending to an exchange" /></div>}
      {prev.isFetching && addrOk && Number(amount) > 0 && <p className="text-xs text-muted">Checking the route…</p>}
      {bq && <div className="rounded-xl border border-white/10 bg-white/[.04] p-3 text-sm">
        <p className="font-semibold">Your {symbol} is on Solana, so Zyva sends it across to {sel?.label}.</p>
        <p className="num mt-1">You get about <b>{arrives} {symbol}</b> · cost about ${bq.costUsd.toFixed(2)} · arrives in ~{Math.max(1, Math.round((bq.etaSec || 120) / 60))} min</p>
      </div>}
      {prev.error && addrOk && !m.error && <ErrorNote error={prev.error} />}
      <ErrorNote error={m.error} />
      {result && <div role="status" className={`rounded-xl border p-3 text-sm ${result.kind === 'held' ? 'border-yellow-500/40 bg-yellow-500/10 text-yellow-300' : 'border-up/40 bg-up/10 text-up'}`}>{result.text} {result.href && <a href={result.href} target="_blank" rel="noreferrer" className="underline">View on explorer</a>}</div>}
      <button className="btn-primary w-full" disabled={m.isPending || !amount || !to || !sel}>{m.isPending ? <Spinner /> : 'Withdraw'}</button>
      <p className="text-[11px] text-muted">You’ll be asked for your PIN and to confirm it’s you. Daily limits apply. Only send to an address on the same network you chose: funds sent to the wrong network cannot be recovered.</p>
    </form>
  );
}
