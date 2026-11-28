import type { NextRequest } from 'next/server';
import { route, type AuthedUser } from '@/lib/api/http';
import { query } from '@/lib/db';
import { ZyvaError } from '@/types';

type Role = 'support' | 'admin';
const RANK: Record<string, number> = { user: 0, support: 1, admin: 2 };

export async function audit(actorId: string | null, action: string, targetType: string | null, targetId: string | null, detail: Record<string, unknown> = {}) {
  await query('INSERT INTO audit_log (actor_id, action, target_type, target_id, detail) VALUES ($1,$2,$3,$4,$5)',
    [actorId, action, targetType, targetId, JSON.stringify(detail)]);
}

type Handler<P> = (ctx: { req: NextRequest; user: AuthedUser; params: P }) => Promise<Response>;

/** Role-gated route. Non-staff get 404 so the admin surface is not discoverable. */
export function adminRoute<P = Record<string, string>>(minRole: Role, handler: Handler<P>) {
  return route<P>({ ratePerSec: 20, name: 'admin' }, async (ctx) => {
    if ((RANK[ctx.user.role] ?? 0) < RANK[minRole]) throw new ZyvaError('NOT_FOUND', 'Not found', 404);
    return handler(ctx);
  });
}
