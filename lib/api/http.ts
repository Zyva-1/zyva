import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { ZyvaError } from '@/types';
import { verifyJwt } from '@/lib/auth/jwt';
import { one } from '@/lib/db';

export interface AuthedUser {
  id: string;
  handle: string | null;
  privacy_mode: 'public' | 'followers' | 'private';
  status: string;
  role: 'user' | 'support' | 'admin';
}

export function problem(code: string, detail: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json(
    { type: `https://zyva.app/errors/${code.toLowerCase()}`, title: code, status, code, detail, ...extra },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  );
}

/** JSON with bigint support (bigints become decimal strings). */
export function json(data: unknown, init?: ResponseInit) {
  const body = JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
  return new NextResponse(body, { ...init, headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) } });
}

// Every API call used to cost a database trip just to look the user up. With a database in another country that is 100-400 ms each,
// so the row is remembered for a few seconds. A suspension therefore takes effect within SEC seconds.
const userCache = new Map<string, { u: AuthedUser; exp: number }>();
const USER_CACHE_MS = 5_000;
export const forgetUser = (id: string) => userCache.delete(id);

export async function getUser(req: NextRequest): Promise<AuthedUser | null> {
  const auth = req.headers.get('authorization');
  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : req.cookies.get('zyva_at')?.value;
  if (!token) return null;
  const claims = verifyJwt(token);
  if (!claims) return null;
  const hit = userCache.get(claims.sub);
  if (hit && hit.exp > Date.now()) return hit.u;
  const u = await one<AuthedUser>('SELECT id, handle, privacy_mode, status, role FROM users WHERE id=$1', [claims.sub]);
  if (!u || u.status !== 'active') { userCache.delete(claims.sub); return null; }
  if (userCache.size > 5000) userCache.clear();
  userCache.set(claims.sub, { u, exp: Date.now() + USER_CACHE_MS });
  return u;
}

/**
 * Per-second rate limit kept in this process. It used to ask Redis on EVERY request, which added a full network round trip
 * (200-400 ms when Redis is far away) to every API call. With several servers each one enforces the limit on its own, which is still plenty to stop abuse.
 */
const hits = new Map<string, { n: number; sec: number }>();
function allow(key: string, max: number): boolean {
  const sec = Math.floor(Date.now() / 1000);
  const h = hits.get(key);
  if (!h || h.sec !== sec) {
    if (hits.size > 5000) for (const [k, v] of hits) if (v.sec !== sec) hits.delete(k);
    hits.set(key, { n: 1, sec });
    return true;
  }
  return ++h.n <= max;
}

interface RouteOpts {
  auth?: boolean;
  /** rate limit: max requests per second for this user+route */
  ratePerSec?: number;
  name?: string;
}

type Handler<P> = (ctx: { req: NextRequest; user: AuthedUser; params: P }) => Promise<Response>;

/** Wraps a route handler: auth, rate limiting, error -> RFC 7807 problem+json. */
import { captureError } from '@/lib/monitor';
export function route<P = Record<string, string>>(opts: RouteOpts, handler: Handler<P>) {
  return async (req: NextRequest, ctx: { params: Promise<P> }) => {
    const t0 = process.env.ZYVA_TIMING ? Date.now() : 0;   // set ZYVA_TIMING=1 to print how long each API call takes
    if (t0) { const done = () => console.log(`[timing] ${req.method} ${req.nextUrl.pathname} ${Date.now() - t0}ms`); setImmediate(() => undefined); (req as any).__done = done; }
    try {
      let user = null as AuthedUser | null;
      if (opts.auth !== false) {
        user = await getUser(req);
        if (!user) return problem('UNAUTHENTICATED', 'Sign in required', 401);
      } else {
        user = await getUser(req).catch(() => null);
      }
      // Signed-in users are limited per user. Visitors who are not signed in (public price and search endpoints) are limited per network address,
      // otherwise anyone could hammer those endpoints and use up our quota with the market-data providers.
      if (user) {
        if (opts.ratePerSec && !allow(`${user.id}:${opts.name ?? req.nextUrl.pathname}`, opts.ratePerSec)) return problem('RATE_LIMITED', 'Too many requests', 429);
      } else {
        const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
        if (!allow(`ip:${ip}:${opts.name ?? req.nextUrl.pathname}`, Math.max(opts.ratePerSec ?? 0, 20))) return problem('RATE_LIMITED', 'Too many requests', 429);
      }
      const res = await handler({ req, user: user as AuthedUser, params: await ctx.params });
      (req as any).__done?.();
      return res;
    } catch (e) {
      (req as any).__done?.();
      if (e instanceof ZyvaError) return problem(e.code, e.message, e.status);
      if (e instanceof ZodError) return problem('VALIDATION_ERROR', e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '), 422);
      // A market-data provider that cannot be reached or is too slow is not a bug in Zyva: say so plainly and let the app retry.
      const name = (e as any)?.name, msg = String((e as any)?.message ?? '');
      // Bad input from the caller is never a server crash: unreadable JSON is a 400, a malformed wallet address is a 422.
      if (e instanceof SyntaxError && /JSON/i.test(msg)) return problem('BAD_REQUEST', 'Request body is not valid JSON', 400);
      if (/non-base58|invalid public key|invalid address/i.test(msg)) return problem('VALIDATION_ERROR', 'That address is not valid', 422);
      if (name === 'TimeoutError' || name === 'AbortError' || /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT/i.test(msg)) {
        console.warn(`[api] upstream unavailable on ${req.nextUrl.pathname}: ${msg}`);
        return problem('UPSTREAM_UNAVAILABLE', 'A data provider is not responding right now. Please try again in a moment.', 503);
      }
      console.error('[api] unhandled', e);
      captureError(e, { path: req.nextUrl.pathname, method: req.method });
      // on your own computer, show the real reason on screen so it can be fixed in one step; in production keep it vague
      return problem('INTERNAL', process.env.NODE_ENV === 'production' ? 'Something went wrong' : `Something went wrong: ${(e as Error)?.message ?? e}`, 500);
    }
  };
}
