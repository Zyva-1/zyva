'use client';
import { api } from '@/lib/client/api';

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };

export type PushState = 'unsupported' | 'needs-install' | 'off' | 'on' | 'blocked';

export const isIos = () => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);

export async function pushState(): Promise<PushState> {
  if (typeof window === 'undefined' || !KEY) return 'unsupported';
  // iPhones only allow web push once the site is added to the Home Screen
  if (isIos() && !isStandalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  try {
    const r = await navigator.serviceWorker.getRegistration('/sw.js');
    return (await r?.pushManager.getSubscription()) ? 'on' : 'off';
  } catch { return 'off'; }
}

export async function enablePush(): Promise<PushState> {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return 'blocked';
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(KEY!) });
  const j = sub.toJSON();
  await api('/notifications/push', { method: 'POST', body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys }) });
  return 'on';
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  const sub = await reg?.pushManager.getSubscription();
  if (sub) { await api('/notifications/push', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {}); await sub.unsubscribe(); }
}

/** Already allowed on this device: quietly re-send the subscription so a new login / rotated endpoint keeps receiving. */
export async function refreshPush(): Promise<void> {
  if ((await pushState()) === 'off' && Notification.permission === 'granted') await enablePush().catch(() => {});
  else if ((await pushState()) === 'on') {
    const r = await navigator.serviceWorker.getRegistration('/sw.js'); const j = (await r?.pushManager.getSubscription())?.toJSON();
    if (j?.endpoint) await api('/notifications/push', { method: 'POST', body: JSON.stringify({ endpoint: j.endpoint, keys: j.keys }) }).catch(() => {});
  }
}
