const sub = '₀₁₂₃₄₅₆₇₈₉';

/** Token price with subscript zeros for tiny values: 0.0000051 -> 0.0₅51 */
export function fmtPrice(p: number | string | null | undefined): string {
  const n = Number(p);
  if (!p && p !== 0) return '—';
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '$0';
  if (n >= 1) return '$' + n.toLocaleString(undefined, { maximumFractionDigits: n >= 100 ? 2 : 4 });
  const s = n.toFixed(20);
  const m = s.match(/^0\.(0*)(\d+)/);
  if (!m) return '$' + n;
  const zeros = m[1].length;
  const digits = m[2].slice(0, 4);
  if (zeros < 4) return '$0.' + m[1] + digits;
  return `$0.0${String(zeros).split('').map((d) => sub[+d]).join('')}${digits}`;
}

export function fmtUsd(v: number | string | null | undefined, opts: { sign?: boolean } = {}): string {
  const n = Number(v);
  if (v === null || v === undefined || !Number.isFinite(n)) return '—';
  const s = Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sign = n < 0 ? '−' : opts.sign && n > 0 ? '+' : '';
  return `${sign}$${s}`;
}

export function fmtCompact(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return '$' + Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 2 }).format(v);
}

/** Always carries a +/− sign so red/green is never the only signal (WCAG). */
export function fmtPct(v: number | string | null | undefined): string {
  const n = Number(v);
  if (v === null || v === undefined || !Number.isFinite(n)) return '—';
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(2)}%`;
}

export const pnlClass = (v: number | string | null | undefined) => (Number(v) > 0 ? 'text-up' : Number(v) < 0 ? 'text-down' : 'text-muted');
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const explorerTx = (h: string) => `https://solscan.io/tx/${h}`;

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${Math.floor(s)}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}
