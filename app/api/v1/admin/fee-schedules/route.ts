import { z } from 'zod';
import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { validateSchedule } from '@/lib/fees/engine';
import { ZyvaError } from '@/types';

export const GET = adminRoute('support', async () =>
  json({ items: await query('SELECT version, tiers, effective_from FROM fee_schedules ORDER BY version DESC') }));

const Tier = z.object({ tier: z.string().min(1).max(8), minUsd: z.string().regex(/^\d+(\.\d{1,6})?$/), maxUsd: z.string().regex(/^\d+(\.\d{1,6})?$/).nullable(), rateBps: z.number().int().min(0).max(1000) });
const Body = z.object({ tiers: z.array(Tier).min(1).max(12), effectiveFrom: z.string().datetime() });

/** New fee schedule version. Schedules are append-only; effective time must be in the future so past quotes are never re-priced. */
export const POST = adminRoute('admin', async ({ req, user }) => {
  const b = Body.parse(await req.json());
  if (new Date(b.effectiveFrom).getTime() < Date.now() + 60_000) throw new ZyvaError('INVALID', 'effectiveFrom must be at least 1 minute in the future', 422);
  try { validateSchedule({ version: 0, effectiveFrom: b.effectiveFrom, tiers: b.tiers }); }
  catch (e: any) { throw new ZyvaError('INVALID_SCHEDULE', e.message, 422); }
  const next = ((await one<{ v: number }>('SELECT COALESCE(max(version),0)+1 AS v FROM fee_schedules'))?.v) ?? 1;
  await query('INSERT INTO fee_schedules (version, tiers, effective_from) VALUES ($1,$2,$3)', [next, JSON.stringify(b.tiers), b.effectiveFrom]);
  await audit(user.id, 'fees.publish', 'fee_schedule', String(next), b);
  return json({ ok: true, version: next }, { status: 201 });
});
