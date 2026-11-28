'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useSendTransaction, useSignTypedData, useWallets } from '@privy-io/react-auth';
import { encodeFunctionData, parseAbi } from 'viem';
import { api } from '@/lib/client/api';
import { fmtUsd } from '@/lib/client/format';
import { ErrorNote, Spinner } from '@/components/ui/bits';
import type { Account } from './types';

const USDC = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
const ERC20 = parseAbi(['function transfer(address to, uint256 value) returns (bool)']);

/** Send USDC from the user's Zyva wallet (on Arbitrum) to Hyperliquid's deposit contract. They are credited to the same address. */
export function DepositForm({ acct, onDone }: { acct: Account; onDone?: () => void }) {
  const { sendTransaction } = useSendTransaction();
  const [amt, setAmt] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [sent, setSent] = useState(false);
  const qc = useQueryClient();
  const n = Number(amt);
  const low = n > 0 && n < acct.minDeposit;
  const tooMuch = n > acct.walletUsdc + 1e-9;
  const noGas = acct.walletGasEth < 0.00003;
  async function go() {
    setBusy(true); setErr(null);
    try {
      const data = encodeFunctionData({ abi: ERC20, functionName: 'transfer', args: [acct.bridge as `0x${string}`, BigInt(Math.round(n * 1e6))] });
      await sendTransaction({ to: USDC, data, value: '0x0', chainId: 42161 }, { address: acct.address! });
      setSent(true); setAmt(''); qc.invalidateQueries({ queryKey: ['perps-account'] }); onDone?.();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-muted"><span>USDC in your wallet (Arbitrum)</span><button className="font-semibold text-brand" onClick={() => setAmt(String(Math.floor(acct.walletUsdc * 100) / 100))}>Max {fmtUsd(acct.walletUsdc)}</button></div>
      <div className="flex items-center gap-2 rounded-2xl bg-white/[.05] px-4 py-3"><input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00" className="num w-full bg-transparent text-2xl font-bold outline-none" /><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">USDC</span></div>
      {acct.walletUsdc < acct.minDeposit && <p className="rounded-xl bg-white/[.04] p-3 text-xs leading-relaxed text-muted">You need at least ${acct.minDeposit} of USDC on <b className="text-slate-200">Arbitrum</b> in your Zyva wallet. Use <Link href="/wallet" className="font-semibold text-brand">Wallet → Cross-chain</Link> to swap into USDC on Arbitrum, or deposit it there directly.</p>}
      {noGas && acct.walletUsdc >= acct.minDeposit && <p className="rounded-xl bg-white/[.04] p-3 text-xs leading-relaxed text-muted">You also need a tiny amount of ETH on Arbitrum (about $0.50) for the network fee.</p>}
      {low && <p className="text-xs text-down">The smallest deposit is ${acct.minDeposit}. Smaller amounts can be lost.</p>}
      {tooMuch && <p className="text-xs text-down">That is more than the USDC in your wallet.</p>}
      <ErrorNote error={err} />
      {sent && <p className="rounded-xl bg-up/10 p-3 text-xs text-up">Deposit sent. It shows up here in about a minute.</p>}
      <button disabled={busy || !(n >= acct.minDeposit) || tooMuch || noGas} onClick={go} className="btn-primary w-full !py-3 disabled:opacity-40">{busy ? <Spinner /> : `Deposit ${n > 0 ? fmtUsd(n) : ''}`}</button>
    </div>
  );
}

/** Take money out of the perps account back to the user's own Zyva wallet. The user signs the request with their wallet. */
export function WithdrawForm({ acct, onDone }: { acct: Account; onDone?: () => void }) {
  const { wallets } = useWallets();
  const { signTypedData } = useSignTypedData();
  const [amt, setAmt] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const qc = useQueryClient();
  const n = Number(amt);
  async function go() {
    setBusy(true); setErr(null);
    try {
      if (!wallets.find((w) => w.address.toLowerCase() === acct.address)) throw new Error('Wallet not ready');
      const p = await api<{ time: number; amount: string; typedData: any }>('/perps/withdraw', { method: 'POST', body: JSON.stringify({ amount: n }) });
      const { signature } = await signTypedData(p.typedData, { address: acct.address! });
      await api('/perps/withdraw', { method: 'PUT', body: JSON.stringify({ amount: p.amount, time: p.time, signature }) });
      setDone(true); setAmt(''); qc.invalidateQueries({ queryKey: ['perps-account'] }); onDone?.();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-muted"><span>Free to withdraw</span><button className="font-semibold text-brand" onClick={() => setAmt(String(Math.floor(acct.withdrawable * 100) / 100))}>Max {fmtUsd(acct.withdrawable)}</button></div>
      <div className="flex items-center gap-2 rounded-2xl bg-white/[.05] px-4 py-3"><input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00" className="num w-full bg-transparent text-2xl font-bold outline-none" /><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold">USDC</span></div>
      <p className="text-xs leading-relaxed text-muted">Goes to your Zyva wallet on Arbitrum in about 5 minutes. A $1 network fee applies. Money in open positions is not available until you close them.</p>
      <ErrorNote error={err} />
      {done && <p className="rounded-xl bg-up/10 p-3 text-xs text-up">Withdrawal sent. Look for it in your wallet shortly.</p>}
      <button disabled={busy || !(n >= 2) || n > acct.withdrawable + 1e-9} onClick={go} className="btn-primary w-full !py-3 disabled:opacity-40">{busy ? <Spinner /> : `Withdraw ${n > 0 ? fmtUsd(n) : ''}`}</button>
    </div>
  );
}

/** One-time: the user's wallet signs two messages. One approves a trading-only key, one approves Zyva's small fee. */
export function EnableCard({ acct }: { acct: Account }) {
  const { signTypedData } = useSignTypedData();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const qc = useQueryClient();
  async function go() {
    setBusy(true); setErr(null);
    try {
      const p = await api<{ steps: { type: string; typedData: any }[] }>('/perps/enable', { method: 'POST' });
      const sigs: Record<string, string> = {};
      for (const s of p.steps) sigs[s.type] = (await signTypedData(s.typedData, { address: acct.address! })).signature;
      await api('/perps/enable', { method: 'PUT', body: JSON.stringify(sigs) });
      await qc.invalidateQueries({ queryKey: ['perps-account'] });
    } catch (e) { setErr(e); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <ul className="space-y-2 text-sm text-slate-300">
        <li className="flex gap-2"><span className="text-brand">•</span>Approves a trading-only key. It can open and close positions but <b>can never withdraw</b> your money.</li>
        <li className="flex gap-2"><span className="text-brand">•</span>Approves Zyva’s fee of up to {acct.builderFeeBps}% per trade, on top of the exchange’s own fee.</li>
        <li className="flex gap-2"><span className="text-brand">•</span>You sign twice with your wallet. Once. Nothing is spent.</li>
      </ul>
      <ErrorNote error={err} />
      <button onClick={go} disabled={busy} className="btn-primary w-full !py-3">{busy ? <Spinner /> : 'Turn on perps trading'}</button>
    </div>
  );
}
