import crypto from 'node:crypto';
import { env } from '@/lib/env';

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export interface JwtClaims { sub: string; exp: number; iat: number; }

export function signJwt(userId: string, ttlSec = 15 * 60): string {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ sub: userId, iat: now, exp: now + ttlSec } satisfies JwtClaims));
  const sig = crypto.createHmac('sha256', env.jwtSecret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

export function verifyJwt(token: string): JwtClaims | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, b, s] = parts;
  const expected = crypto.createHmac('sha256', env.jwtSecret).update(`${h}.${b}`).digest();
  const given = Buffer.from(s, 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(b, 'base64url').toString()) as JwtClaims;
    if (claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

export function newRefreshToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token) };
}
export const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
