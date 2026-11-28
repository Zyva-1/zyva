import { z } from 'zod';
import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

export const GET = adminRoute('support', async () => {
  const rows = await query('SELECT key, enabled, reason, updated_at FROM kill_switches ORDER BY key');
  const have = new Set(rows.map((r: any) => r.key));
  const base = ['global', 'trading', 'withdrawals'].filter((k) => !have.has(k)).map((key) => ({ key, enabled: false, reason: null, updated_at: null }));
  return json({ items: [...base, ...rows] });
});

const Body = z.object({
  key: z.string().regex(/^(global|trading|withdrawals|token:[1-9A-HJ-NP-Za-km-z]{32,44})$/),
  enabled: z.boolean(),
  reason: z.string().min(3).max(200),
});

/** enabled=true switches the feature OFF (see lib/killswitch.ts). */
export const PUT = adminRoute('admin', async ({ req, user }) => {
  const b = Body.parse(await req.json());
  await query(
    `INSERT INTO kill_switches (key, enabled, reason, updated_at) VALUES ($1,$2,$3, now())
     ON CONFLICT (key) DO UPDATE SET enabled=$2, reason=$3, updated_at=now()`, [b.key, b.enabled, b.reason]);
  if (b.key.startsWith('token:')) await query('UPDATE tokens SET blocked=$2 WHERE address=$1', [b.key.slice(6), b.enabled]);
  await audit(user.id, b.enabled ? 'killswitch.on' : 'killswitch.off', 'kill_switch', b.key, { reason: b.reason });
  return json({ ok: true });
});
