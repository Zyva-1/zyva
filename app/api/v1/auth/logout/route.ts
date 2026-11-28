import { NextResponse } from 'next/server';
import { route } from '@/lib/api/http';
import { revokeRefresh } from '@/lib/auth/users';
import { clearAuthCookies } from '@/lib/auth/cookies';

export const POST = route({ auth: false }, async ({ req }) => {
  const rt = req.cookies.get('zyva_rt')?.value;
  if (rt) await revokeRefresh(rt);
  const res = NextResponse.json({ ok: true });
  clearAuthCookies(res);
  return res;
});
