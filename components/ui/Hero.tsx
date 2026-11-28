'use client';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/ui/Icon';

/** Round labelled action button, as used under the balance. */
export function Action({ icon, label, href, onClick }: { icon: IconName; label: string; href?: string; onClick?: () => void }) {
  const inner = (<>
    <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-white transition group-hover:bg-white/20 group-active:scale-95"><Icon name={icon} size={22} /></span>
    <span className="text-xs font-semibold text-white/85">{label}</span>
  </>);
  const cls = 'group flex w-[72px] flex-col items-center gap-2';
  return href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

export const TONES = ['#a3b5ff', '#4f7cff', '#2dd4bf', '#f5b84b', '#f472b6', '#a78bfa', '#64748b'];

/** Ring chart: each segment is a share of the total. */
export function Donut({ parts, size = 168, stroke = 18, center }: { parts: { value: number; color: string; label: string }[]; size?: number; stroke?: number; center?: React.ReactNode }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r; const gap = parts.length > 1 ? 5 : 0;
  let acc = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label="Allocation">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth={stroke} />
        {parts.filter((p) => p.value > 0).map((p) => {
          const len = Math.max((p.value / total) * c - gap, 1);
          const el = <circle key={p.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} />;
          acc += (p.value / total) * c; return el;
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{center}</div>
    </div>
  );
}
