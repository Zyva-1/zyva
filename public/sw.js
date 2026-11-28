/* Zyva service worker: web push + notification click. Intentionally no fetch caching (money app: never serve stale data). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  let d = { title: 'Zyva', body: '', url: '/home' };
  try { d = { ...d, ...event.data.json() }; } catch {}
  // the person is looking at Zyva right now: the in-page toast already shows it, so no duplicate system notification
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { if (cs.some((c) => c.visibilityState === 'visible' && c.focused)) return; return Promise.all([
    self.registration.showNotification(d.title, { body: d.body, icon: '/icon-192.png', badge: '/icon-192.png', tag: d.tag, renotify: !!d.tag, data: { url: d.url } }),
    self.registration.getNotifications().then((l) => (self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge(l.length) : null)).catch(() => {}),
  ]); }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  try { self.navigator.clearAppBadge && self.navigator.clearAppBadge(); } catch {}
  const url = (event.notification.data && event.notification.data.url) || '/home';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
