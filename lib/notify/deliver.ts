import webpush from 'web-push';
import { query } from '@/lib/db';
import { env } from '@/lib/env';
import { describe } from '@/lib/notify';

let vapidReady = false;
function initPush(): boolean {
  if (vapidReady) return true;
  if (!env.vapidPublic || !env.vapidPrivate) return false;
  webpush.setVapidDetails(env.vapidSubject, env.vapidPublic, env.vapidPrivate);
  vapidReady = true;
  return true;
}

const EMAIL_KINDS = new Set(['deposit.completed', 'withdrawal.confirmed', 'trade.failed', 'followed.trade']);
/** Don't email one follower about the same trader more than once per window (push is not throttled). */
const FOLLOW_EMAIL_WINDOW_MIN = 5;

export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  if (!env.resendKey) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.emailFrom, to, subject, text }),
  });
  return r.ok;
}

/** Worker job: send web push (and email for money events) for new notifications, then mark them delivered. */
export async function deliverNotifications(): Promise<number> {
  const rows = await query<any>(
    `SELECT n.id, n.user_id, n.kind, n.payload, u.email,
            COALESCE(p.push_enabled, TRUE) AS push_on, COALESCE(p.email_enabled, TRUE) AS email_on
       FROM notifications n JOIN users u ON u.id = n.user_id
       LEFT JOIN notification_prefs p ON p.user_id = n.user_id
      WHERE n.delivered_at IS NULL AND (n.deliver_at IS NULL OR n.deliver_at <= now()) ORDER BY n.id LIMIT 100`);
  if (!rows.length) return 0;
  const pushOk = initPush();
  for (const n of rows) {
    const d = describe(n.kind, n.payload);
    try {
      if (pushOk && n.push_on) {
        const subs = await query<any>('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id=$1', [n.user_id]);
        await Promise.all(subs.map(async (s) => {
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              JSON.stringify({ title: d.title, body: d.body, url: d.url, tag: `n${n.id}` }), { TTL: 3600 });
          } catch (e: any) {
            if (e.statusCode === 404 || e.statusCode === 410) await query('DELETE FROM push_subscriptions WHERE endpoint=$1', [s.endpoint]);
          }
        }));
      }
      if (n.email_on && n.email && EMAIL_KINDS.has(n.kind)) {
        let skip = false;
        if (n.kind === 'followed.trade') {
          const recent = await query(
            `SELECT 1 FROM notifications WHERE user_id=$1 AND kind='followed.trade' AND payload->>'handle'=$2
               AND emailed_at > now() - make_interval(mins => $3) LIMIT 1`, [n.user_id, n.payload?.handle ?? '', FOLLOW_EMAIL_WINDOW_MIN]);
          skip = recent.length > 0;
        }
        if (!skip && await sendEmail(n.email, d.title, `${d.body}\n\n${env.appUrl}${d.url}\n\nManage alerts in Settings.`))
          await query('UPDATE notifications SET emailed_at = now() WHERE id=$1', [n.id]);
      }
    } catch (e: any) {
      console.error('[deliver]', n.id, e?.message ?? e);
    }
    await query('UPDATE notifications SET delivered_at = now() WHERE id=$1', [n.id]);
  }
  return rows.length;
}
