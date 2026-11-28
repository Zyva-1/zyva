'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/client/api';
import { useAuth } from '@/lib/client/auth';
import { fmtUsd } from '@/lib/client/format';
import { useToasts } from '@/lib/client/toast';
import { DEMO } from '@/lib/client/demo';
import { attention, AttentionReset } from '@/components/Attention';
import { pushState } from '@/lib/client/push';

/** Opens the SSE stream and turns events into toasts, confetti on profitable closes, and query refreshes. */
export function Realtime() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const push = useToasts((s) => s.push);
  const celebrate = useToasts((s) => s.celebrate);

  useEffect(() => {
    if (!me) return;
    if (DEMO) {
      const t = setTimeout(() => { push({ title: '@kairo made a move', body: 'new position WIF · $240', href: '/trade/EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' }); }, 9000);
      return () => clearTimeout(t);
    }
    let es: EventSource | null = null;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout>;
    const open = () => {
      if (stopped) return;
      es = new EventSource('/api/v1/stream');
      es.addEventListener('notification', (e) => {
        const n = JSON.parse((e as MessageEvent).data);
        const pnl = n.payload?.pnlUsd != null ? Number(n.payload.pnlUsd) : null;
        const tone = n.kind === 'trade.failed' ? 'down' : pnl != null ? (pnl >= 0 ? 'up' : 'down') : 'default';
        const body = n.kind === 'trade.confirmed' && pnl != null ? `${n.body} · ${fmtUsd(pnl, { sign: true })} realized` : n.body;
        push({ title: n.title, body, tone, href: n.url, action: n.kind === 'trade.confirmed' && pnl != null ? { label: 'Share', href: `/api/v1/share/${n.payload.orderId}` } : undefined });
        if (n.kind === 'trade.confirmed' && pnl != null && pnl > 0) celebrate();
        pushState().then((st) => attention(n.title, st === 'on')).catch(() => attention(n.title, false));
        for (const k of ['notifications', 'notifications-full', 'portfolio', 'feed', 'wallet']) qc.invalidateQueries({ queryKey: [k] });
      });
      es.addEventListener('order', () => { qc.invalidateQueries({ queryKey: ['portfolio'] }); qc.invalidateQueries({ queryKey: ['order'] }); });
      es.onerror = async () => {
        es?.close();
        await api('/me').catch(() => {}); // refreshes an expired access token if needed
        retry = setTimeout(open, 1500);
      };
    };
    open();
    return () => { stopped = true; clearTimeout(retry); es?.close(); };
  }, [me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <AttentionReset />;
}

export function Toasts() {
  const { toasts, dismiss, burst } = useToasts();
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 top-14 z-[60] flex flex-col items-center gap-2 px-3 md:items-end md:pr-6" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto w-full max-w-sm animate-slide-in rounded-xl border bg-panel p-3 shadow-xl ${t.tone === 'up' ? 'border-up/50' : t.tone === 'down' ? 'border-down/50' : 'border-line'}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {t.href ? <Link href={t.href} onClick={() => dismiss(t.id)} className="font-semibold">{t.title}</Link> : <p className="font-semibold">{t.title}</p>}
                {t.body && <p className="text-sm text-muted">{t.body}</p>}
                {t.action && <a href={t.action.href} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-brand underline">{t.action.label}</a>}
              </div>
              <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-muted hover:text-white">✕</button>
            </div>
          </div>
        ))}
      </div>
      {burst > 0 && <Confetti key={burst} />}
    </>
  );
}

const COLORS = ['#a3b5ff', '#22c55e', '#facc15', '#38bdf8', '#f472b6'];
function Confetti() {
  const bits = Array.from({ length: 36 }, (_, i) => ({ i, left: Math.random() * 100, delay: Math.random() * 0.4, dur: 1.4 + Math.random() * 1.2, c: COLORS[i % COLORS.length], rot: Math.random() * 360 }));
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      {bits.map((b) => <span key={b.i} className="confetti-bit" style={{ left: `${b.left}%`, background: b.c, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, transform: `rotate(${b.rot}deg)` }} />)}
    </div>
  );
}
