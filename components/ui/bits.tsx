'use client';
import { friendlyMessage } from '@/lib/friendly-error';
import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client/api';

export function Spinner({ className = '' }: { className?: string }) {
  return <span className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white ${className}`} aria-label="Loading" />;
}
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-panel2 ${className}`} />;
}
export function Empty({ title, hint, href, cta }: { title: string; hint?: string; href?: string; cta?: string }) {
  return (
    <div className="card p-8 text-center">
      <p className="font-semibold">{title}</p>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {href && <Link href={href} className="btn-primary mt-4">{cta}</Link>}
    </div>
  );
}
export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return <p role="alert" className="rounded-xl border border-down/40 bg-down/10 px-3 py-2 text-sm text-down">{friendlyMessage(error)}</p>;
}

const RISK: Record<string, { label: string; cls: string }> = {
  low: { label: 'Low risk', cls: 'border-up/40 bg-up/10 text-up' },
  medium: { label: 'Medium risk', cls: 'border-yellow-500/40 bg-yellow-500/10 text-yellow-400' },
  high: { label: 'High risk', cls: 'border-orange-500/40 bg-orange-500/10 text-orange-400' },
  blocked: { label: 'Blocked', cls: 'border-down/40 bg-down/10 text-down' },
  unknown: { label: 'Unchecked', cls: 'border-line bg-panel2 text-muted' },
};
export function RiskBadge({ level, reasons }: { level?: string; reasons?: string[] }) {
  const r = RISK[level ?? 'unknown'] ?? RISK.unknown;
  return (
    <span title={(reasons ?? []).join('\n')} className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${r.cls}`}>
      {r.label}
    </span>
  );
}

/** Real logos for the main coins, used when the caller has none (wallet lists, pickers). */
const CORE_LOGO: Record<string, string> = {
  BTC: 'https://assets.coingecko.com/coins/images/1/small/bitcoin.png',
  ETH: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png',
  SOL: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
  USDC: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
};
const GLYPH: Record<string, { bg: string; g: string }> = {
  BTC: { bg: '#f7931a', g: '₿' }, ETH: { bg: '#627eea', g: 'Ξ' }, SOL: { bg: '#14f195', g: '◎' }, USDT: { bg: '#26a17b', g: '₮' }, USDC: { bg: '#2775ca', g: '$' },
};
function hue(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
/** Logos for every coin the wallet lists, fetched once and shared by all avatars. */
function useCoinLogos(): Record<string, string> {
  const q = useQuery({ queryKey: ['coin-logos'], queryFn: () => api<{ logos: Record<string, string> }>('/coin-logos'), staleTime: 3_600_000, retry: 1 });
  return q.data?.logos ?? {};
}
export function TokenAvatar({ src, symbol, size = 36 }: { src?: string | null; symbol: string; size?: number }) {
  const [fail, setFail] = useState(0);
  const logos = useCoinLogos();
  const sym = symbol.toUpperCase();
  // try, in order: the logo we were given, our core logos, the CoinGecko lookup, a public icon set; then a lettered circle
  const chain = [src, CORE_LOGO[sym], logos[sym], /^[A-Z0-9]{2,10}$/.test(sym) ? `https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/128/color/${sym.toLowerCase()}.png` : null].filter((x, i, a): x is string => !!x && a.indexOf(x) === i);
  const cur = chain[fail];
  // eslint-disable-next-line @next/next/no-img-element
  if (cur) return <img key={cur} src={cur} alt="" width={size} height={size} onError={() => setFail((n) => n + 1)} className="rounded-full bg-panel2" style={{ width: size, height: size }} />;
  const k = GLYPH[symbol.toUpperCase()];
  if (k) return <div className="flex items-center justify-center rounded-full font-bold text-white" style={{ width: size, height: size, background: k.bg, fontSize: size * 0.5 }}>{k.g}</div>;
  return <div className="flex items-center justify-center rounded-full text-xs font-bold text-white" style={{ width: size, height: size, background: `hsl(${hue(symbol)} 45% 38%)` }}>{symbol.slice(0, 2).toUpperCase()}</div>;
}

/** Shortened token address with a copy button. Click it and the full address is on the clipboard. */
export function CopyMint({ mint, className = '' }: { mint: string; className?: string }) {
  const [done, setDone] = useState(false);
  const short = mint.length > 12 ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : mint;
  async function copy(e: React.MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    try { await navigator.clipboard.writeText(mint); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ }
  }
  return (
    <button type="button" onClick={copy} title={`Copy token address\n${mint}`} aria-label="Copy token address"
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-white/[.07] px-1.5 py-0.5 font-mono text-[11px] text-muted hover:bg-white/15 hover:text-white ${className}`}>
      {done ? 'Copied' : short}
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
    </button>
  );
}
