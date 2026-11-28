import { notify } from '@/lib/notify';
import { z } from 'zod';
import { route, json } from '@/lib/api/http';
import { one, query } from '@/lib/db';
import { ZyvaError } from '@/types';

const Body = z.object({ handle: z.string().min(3).max(20) });

export const POST = route({ ratePerSec: 5, name: 'follows' }, async ({ req, user }) => {
  const { handle } = Body.parse(await req.json());
  const target = await one<{ id: string; privacy_mode: string }>(`SELECT id, privacy_mode FROM users WHERE handle=$1 AND status='active'`, [handle]);
  // private traders cannot be followed and are indistinguishable from non-existent ones
  if (!target || target.privacy_mode === 'private') throw new ZyvaError('NOT_FOUND', 'Trader not found', 404);
  if (target.id === user.id) throw new ZyvaError('INVALID', 'You cannot follow yourself', 422);
  const ins = await query('INSERT INTO follows (follower_id, followee_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING 1', [user.id, target.id]);
  if (ins.length && user.handle) await notify(null, target.id, 'follower.new', { handle: user.handle });
  return json({ ok: true }, { status: 201 });
});
