'use client';
import { useEffect } from 'react';

/** When a notification arrives while the tab is in the background: flash the tab title, set the app-icon badge and play a soft ping. Cleared on return. */
let unseen = 0, timer: ReturnType<typeof setInterval> | null = null, base = '';
function clear() {
  unseen = 0;
  if (timer) { clearInterval(timer); timer = null; }
  if (base) document.title = base;
  try { (navigator as any).clearAppBadge?.(); } catch {}
}
function ping() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext; if (!Ctx) return;
    const ac = new Ctx(), o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.value = 880; g.gain.setValueAtTime(0.0001, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.15, ac.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.35);
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.4); setTimeout(() => ac.close().catch(() => {}), 600);
  } catch { /* autoplay blocked: fine */ }
}
export function attention(title: string, hasPush: boolean) {
  if (typeof document === 'undefined' || !document.hidden) return;
  if (!base) base = document.title.replace(/^\(\d+\)\s*•?\s*/, '');
  unseen++;
  try { (navigator as any).setAppBadge?.(unseen); } catch {}
  if (!timer) {
    let on = false;
    timer = setInterval(() => { on = !on; document.title = on ? `(${unseen}) ${title}` : base; }, 1200);
  }
  ping();
  // no push set up on this device: still raise a system notification while the page is open in the background
  if (!hasPush && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification(title, { icon: '/icon-192.png', tag: 'zyva-live' }); } catch {}
  }
}
export function AttentionReset() {
  useEffect(() => {
    const v = () => { if (!document.hidden) clear(); };
    document.addEventListener('visibilitychange', v); window.addEventListener('focus', v);
    return () => { document.removeEventListener('visibilitychange', v); window.removeEventListener('focus', v); };
  }, []);
  return null;
}
