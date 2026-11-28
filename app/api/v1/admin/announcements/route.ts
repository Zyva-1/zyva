import { z } from 'zod';
import { adminRoute, audit } from '@/lib/admin/guard';
import { json } from '@/lib/api/http';
import { query } from '@/lib/db';

export const GET = adminRoute('support', async () =>
  json({ items: await query('SELECT id, message, level, active, created_at FROM announcements ORDER BY id DESC LIMIT 50') }));

const Create = z.object({ message: z.string().min(3).max(240), level: z.enum(['info', 'warning', 'critical']).default('info') });
export const POST = adminRoute('admin', async ({ req, user }) => {
  const b = Create.parse(await req.json());
  const r = await query('INSERT INTO announcements (message, level, created_by) VALUES ($1,$2,$3) RETURNING id', [b.message, b.level, user.id]);
  await audit(user.id, 'announcement.create', 'announcement', String(r[0].id), b);
  return json({ ok: true, id: r[0].id }, { status: 201 });
});

const Patch = z.object({ id: z.number().int(), active: z.boolean() });
export const PATCH = adminRoute('admin', async ({ req, user }) => {
  const b = Patch.parse(await req.json());
  await query('UPDATE announcements SET active=$2 WHERE id=$1', [b.id, b.active]);
  await audit(user.id, 'announcement.toggle', 'announcement', String(b.id), b);
  return json({ ok: true });
});
