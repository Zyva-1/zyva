import * as Sentry from '@sentry/nextjs';

/** Error monitoring. A no-op until SENTRY_DSN is set, so local dev and tests are unaffected. */
const dsn = () => process.env.SENTRY_DSN ?? '';
let ready = false;

export function initMonitor(service: 'web' | 'worker' = 'web') {
  if (ready || !dsn()) return;
  Sentry.init({
    dsn: dsn(), environment: process.env.NODE_ENV, tracesSampleRate: 0.05,
    initialScope: { tags: { service } },
    // never ship secrets or wallet material
    beforeSend(ev) { if (ev.request) { delete ev.request.cookies; delete ev.request.headers; delete ev.request.data; } return ev; },
  });
  ready = true;
}

export function captureError(e: unknown, ctx?: Record<string, unknown>) {
  if (!ready) return;
  Sentry.withScope((s) => { if (ctx) s.setExtras(ctx); Sentry.captureException(e); });
}

export const flushMonitor = (ms = 2000) => (ready ? Sentry.flush(ms) : Promise.resolve(true));
