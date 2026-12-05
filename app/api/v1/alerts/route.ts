import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { checkAlerts, createAlert, listAlerts } from '@/lib/alerts/engine';
import { ALERT_KINDS } from '@/lib/alerts/rules';

const Body = z.object({
  mint: z.string().min(32).max(44),
  kind: z.enum(ALERT_KINDS as [string, ...string[]]),
  target: z.number().positive().finite(),
  windowMin: z.number().int().optional(),
});

export const POST = route({ ratePerSec: 3, name: 'alert-create' }, async ({ req, user }) => {
  const b = Body.parse(await req.json());
  return json(await createAlert(user.id, b as any), { status: 201 });
});

// Safety net for when no worker or pinger is running: opening the Alerts page also checks all alerts (at most once every 15 seconds).
let lastCheck = 0;

/** ?scope=open (default) or history; ?mint= limits to one token */
export const GET = route({ ratePerSec: 5, name: 'alert-list' }, async ({ req, user }) => {
  const u = new URL(req.url);
  if (Date.now() - lastCheck > 15_000) { lastCheck = Date.now(); await checkAlerts().catch((e) => console.error('[alerts] check failed', e?.message ?? e)); }
  return json({ items: await listAlerts(user.id, u.searchParams.get('scope') === 'history' ? 'history' : 'open', u.searchParams.get('mint') ?? undefined) });
});
