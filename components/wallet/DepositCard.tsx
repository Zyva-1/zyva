'use client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '@/lib/client/api';
import { ErrorNote, Skeleton, TokenAvatar } from '@/components/ui/bits';
import { CHAINS, COINS, isMint, type Coin } from '@/lib/wallet/assets';
import type { SheetCoin } from '@/components/wallet/sheet-store';

/** Deposit any coin or token: pick the asset (or paste a Solana token mint), pick the network, get the address. */
export function DepositCard({ locked }: { locked?: SheetCoin | null }) {
  // Opened from a coin in "My balance": that coin only, no coin picker. Opened from the Deposit button: full picker.
  const start: Coin = locked
    ? COINS.find((c) => c.symbol === locked.symbol) ?? { symbol: locked.symbol, name: locked.name, networks: ['solana'], logo: locked.logo }
    : COINS[2];
  const [coin, setCoin] = useState<Coin>(start);
  const [chain, setChain] = useState(start.networks[0]);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [copied, setCopied] = useState(false);
  const t = term.trim();
  const found = useQuery({ queryKey: ['dep-search', t], queryFn: () => api<{ results: any[] }>(`/tokens/search?q=${encodeURIComponent(t)}`), enabled: open && t.length >= 2, retry: false });
  const catalog = useQuery({ queryKey: ['coin-catalog', t.toLowerCase()], queryFn: () => api<{ coins: { id: string; symbol: string; name: string; logo: string | null; rank: number | null }[] }>(`/coins/search?q=${encodeURIComponent(t)}`), enabled: open && !isMint(t), staleTime: 300_000, retry: false });
  const [picking, setPicking] = useState<string | null>(null);
  const [pickErr, setPickErr] = useState('');
  const list = useMemo(() => {
    const q = t.toLowerCase();
    return q ? COINS.filter((c) => c.symbol.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) : COINS;
  }, [t]);
  const more = (catalog.data?.coins ?? []).filter((c) => !COINS.some((k) => k.symbol === c.symbol)).slice(0, t ? 15 : 100);
  const pickCatalog = async (c: { id: string; symbol: string; name: string; logo: string | null }) => {
    setPickErr(''); setPicking(c.id);
    try {
      const n = await api<{ networks: { chain: string }[] }>(`/coins/networks?id=${encodeURIComponent(c.id)}`);
      if (!n.networks.length) { setPickErr(`${c.symbol} is not on a network Zyva supports yet.`); return; }
      pick({ symbol: c.symbol, name: c.name, networks: n.networks.map((x) => x.chain), cg: c.id, logo: c.logo });
    } catch (e: any) { setPickErr(e?.message ?? 'Could not load this coin. Try again.'); } finally { setPicking(null); }
  };
  const extra = (found.data?.results ?? []).filter((r) => !COINS.some((c) => c.symbol === r.symbol)).slice(0, 6);
  const pick = (c: Coin) => { setCoin(c); setChain(c.networks[0]); setOpen(false); setTerm(''); };
  const asset = coin.symbol.length > 10 ? coin.symbol : coin.symbol;
  const { data, error, isLoading } = useQuery({ queryKey: ['deposit-address', asset, chain, coin.cg ?? ''], queryFn: () => api<any>(`/wallet/deposit-address?asset=${encodeURIComponent(asset)}&chain=${chain}${coin.cg ? `&cg=${encodeURIComponent(coin.cg)}` : ''}`), retry: false });
  const copy = async () => { try { await navigator.clipboard.writeText(data.address); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ } };
  const shown = isMint(coin.symbol) ? `${coin.name}` : coin.symbol;
  return (
    <div className="space-y-4">
      {locked ? (
        <div className="flex items-center gap-3 rounded-2xl bg-white/[.05] p-3">
          <TokenAvatar src={coin.logo} symbol={isMint(coin.symbol) ? coin.name : coin.symbol} size={40} />
          <span><span className="block font-semibold">{coin.name}</span><span className="block text-xs text-muted">{isMint(coin.symbol) ? 'Solana token' : coin.symbol}</span></span>
        </div>
      ) : (
      <div>
        <p className="label">1 · Choose coin or token</p>
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="input flex items-center justify-between text-left">
          <span><b>{shown}</b> <span className="text-muted">{isMint(coin.symbol) ? '' : `· ${coin.name}`}</span></span><span className="text-muted">▾</span>
        </button>
        {open && (
          <div className="mt-2 rounded-2xl border border-white/10 bg-white/[.03] p-2">
            <input autoFocus className="input !py-2" placeholder="Search coin, token name or paste a Solana mint address" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Search coins" />
            <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
              {list.map((c) => <li key={c.symbol}><button onClick={() => pick(c)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[.06]"><TokenAvatar symbol={c.symbol} size={32} /><span className="flex-1"><span className="block text-sm font-semibold">{c.symbol}</span><span className="block text-xs text-muted">{c.name}</span></span><span className="text-[11px] text-muted">{c.networks.length} network{c.networks.length > 1 ? 's' : ''}</span></button></li>)}
              {more.map((c) => <li key={c.id}><button disabled={!!picking} onClick={() => pickCatalog(c)} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[.06] disabled:opacity-60"><TokenAvatar src={c.logo} symbol={c.symbol} size={32} /><span className="flex-1"><span className="block text-sm font-semibold">{c.symbol}</span><span className="block text-xs text-muted">{c.name}</span></span><span className="text-[11px] text-muted">{picking === c.id ? 'Loading…' : ''}</span></button></li>)}
              {pickErr && <li className="px-2.5 py-2 text-xs text-down">{pickErr}</li>}
              {isMint(t) && <li><button onClick={() => pick({ symbol: t, name: `Token ${t.slice(0, 4)}…${t.slice(-4)}`, networks: ['solana'] })} className="w-full rounded-xl px-2.5 py-2 text-left text-sm hover:bg-white/[.06]">Use token <span className="num">{t.slice(0, 6)}…{t.slice(-4)}</span> on Solana</button></li>}
              {extra.map((r) => <li key={r.mint}><button onClick={() => pick({ symbol: r.mint, name: r.symbol, networks: ['solana'] })} className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[.06]"><TokenAvatar src={r.logo ?? r.logo_url ?? r.imageUrl} symbol={String(r.symbol)} size={32} /><span className="flex-1"><span className="block text-sm font-semibold">{r.symbol}</span><span className="block text-xs text-muted">{r.name} · Solana token</span></span></button></li>)}
              {list.length === 0 && extra.length === 0 && !isMint(t) && <li className="px-2 py-3 text-sm text-muted">{found.isLoading ? 'Searching…' : 'No match. Paste the token’s mint address to deposit any Solana token.'}</li>}
            </ul>
          </div>)}
      </div>
      )}

      <div>
        <p className="label">{locked ? 'Network' : '2 · Choose network'}</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Network">
          {coin.networks.map((n) => <button key={n} role="radio" aria-checked={chain === n} onClick={() => setChain(n)} className={`chip !px-3.5 !py-2 text-sm ${chain === n ? 'chip-on' : ''}`}>{CHAINS[n]?.label ?? n}</button>)}
        </div>
        <p className="mt-2 text-[11px] text-muted">The address changes with the coin and network you pick. Send only {shown} on the network you chose here.</p>
      </div>

      <ErrorNote error={error} />
      {isLoading && <Skeleton className="h-56" />}
      {data?.comingSoon && (
        <div className="rounded-2xl border border-white/10 bg-white/[.04] p-4 text-sm">
          <p className="font-semibold">{CHAINS[chain]?.label} deposits are being enabled</p>
          <p className="mt-1 text-xs text-muted">Your {CHAINS[chain]?.label} address isn’t ready yet, so we don’t show one. Pick a network that is available, or check back soon.</p>
        </div>)}
      {data && !data.comingSoon && data.address && (
        <>
          <div className="mx-auto w-fit rounded-xl bg-white p-3"><QRCodeSVG value={data.address} size={176} /></div>
          <button onClick={copy} className="w-full break-all rounded-xl bg-panel2 px-3 py-3 text-center font-mono text-xs hover:bg-panel2/70" aria-label="Copy address">{data.address}</button>
          <button className="btn-ghost w-full" onClick={copy}>{copied ? 'Copied ✓' : 'Copy address'}</button>
          {data.minDeposit && <p className="text-xs text-muted">Minimum deposit: {data.minDeposit} {shown}</p>}
          <p role="alert" className="rounded-xl border border-yellow-500/40 bg-yellow-500/10 p-3 text-xs text-yellow-300">⚠ {data.warning}</p>
          {data.note && <p className="rounded-xl bg-white/[.05] p-3 text-xs text-muted">{data.note}</p>}
        </>)}
    </div>
  );
}
