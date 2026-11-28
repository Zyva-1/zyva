'use client';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/client/auth';
import { enablePush, isIos, pushState, refreshPush, type PushState } from '@/lib/client/push';

const DISMISS = 'zyva.pushPrompt.dismissed';
const AUTO = 'zyva.pushAuto.tried';
const readAuto = () => { try { return Number(localStorage.getItem(AUTO) ?? 0); } catch { return 0; } };
const read = () => { try { return Number(localStorage.getItem(DISMISS) ?? 0); } catch { return 0; } };

/** A small banner asking the user to turn on phone/browser alerts (once every 3 days at most). On iPhone it explains Add to Home Screen. */
export function PushPrompt() {
  const { me } = useAuth();
  const [st, setSt] = useState<PushState>('on');
  const [err, setErr] = useState('');
  const [hide, setHide] = useState(true);
  useEffect(() => {
    if (!me?.privacy_set) return;
    pushState().then((s) => { setSt(s); if (s === 'on') refreshPush(); });
    setHide(Date.now() - read() < 3 * 86_400_000);
  }, [me?.id, me?.privacy_set]);
  // On by default: the first tap anywhere asks the browser for permission (browsers only allow this after a tap). Tried at most once every 3 days.
  useEffect(() => {
    if (!me?.privacy_set || st !== 'off' || typeof Notification === 'undefined' || Notification.permission !== 'default') return;
    if (Date.now() - readAuto() < 3 * 86_400_000) return;
    const go = () => {
      try { localStorage.setItem(AUTO, String(Date.now())); } catch {}
      enablePush().then(setSt).catch(() => {});
    };
    window.addEventListener('pointerdown', go, { once: true });
    return () => window.removeEventListener('pointerdown', go);
  }, [me?.privacy_set, st]);
  const autoPending = st === 'off' && typeof Notification !== 'undefined' && Notification.permission === 'default' && Date.now() - readAuto() >= 3 * 86_400_000;
  if (!me?.privacy_set || hide || autoPending || st === 'on' || st === 'unsupported' || st === 'blocked') return null;
  const close = () => { try { localStorage.setItem(DISMISS, String(Date.now())); } catch {} setHide(true); };
  const go = async () => { setErr(''); try { setSt(await enablePush()); } catch (e: any) { setErr(e?.message ?? 'Could not turn on alerts'); } };
  return (
    <div className="mx-auto mb-3 flex max-w-3xl items-center gap-3 rounded-2xl border border-brand/40 bg-brand/10 p-3 text-sm" role="region" aria-label="Turn on alerts">
      <span className="text-xl" aria-hidden>🔔</span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Get alerts on your phone</p>
        <p className="text-xs text-muted">
          {st === 'needs-install' ? 'On iPhone: tap Share, then “Add to Home Screen”, open Zyva from there, and come back to turn alerts on.' : 'Trades, deposits, price alerts and followed traders, even when Zyva is closed.'}
          {isIos() && st !== 'needs-install' ? '' : ''}{err && <span className="text-down"> {err}</span>}
        </p>
      </div>
      {st === 'off' && <button className="btn-primary shrink-0" onClick={go}>Turn on</button>}
      <button className="shrink-0 text-xs text-muted underline" onClick={close}>Not now</button>
    </div>
  );
}
