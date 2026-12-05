import { NextRequest, NextResponse } from 'next/server';
import { checkAlerts } from '@/lib/alerts/engine';
import { query } from '@/lib/db';
import { env } from '@/lib/env';
import { deliverNotifications } from '@/lib/notify/deliver';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Runs the price-alert check and sends pending push notifications.
 * Use this when the background worker is not running (for example on Vercel only).
 * Ping it every minute from a free scheduler (cron-job.org) with the header
 *   Authorization: Bearer <CRON_SECRET>
 */
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? new URL(req.url).searchParams.get('key');
  if (!secret || given !== secret) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const out: Record<string, unknown> = {};
  try { await checkAlerts(); out.alerts = 'ok'; } catch (e: any) { out.alerts = String(e?.message ?? e); }
  try { out.delivered = await deliverNotifications(); } catch (e: any) { out.delivered = String(e?.message ?? e); }
  // phone push health check: both keys must be set, and people must have turned alerts on
  const subs = await query<{ n: string }>('SELECT count(*) AS n FROM push_subscriptions').catch(() => [{ n: '?' }]);
  out.push = { publicKeySet: !!env.vapidPublic, privateKeySet: !!env.vapidPrivate, phonesSubscribed: Number(subs[0]?.n ?? 0) };
  return NextResponse.json(out);
}
export const GET = run;
export const POST = run;
