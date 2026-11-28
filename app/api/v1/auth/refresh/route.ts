import { NextResponse } from 'next/server';
import { route } from '@/lib/api/http';
import { rotateRefresh } from '@/lib/auth/users';
import { setAuthCookies } from '@/lib/auth/cookies';
import { ZyvaError } from '@/types';

export const POST = route({ auth: false }, async ({ req }) => {
  const rt = req.cookies.get('zyva_rt')?.value;
  if (!rt) throw new ZyvaError('UNAUTHENTICATED', 'No refresh token', 401);
  const { access, refresh } = await rotateRefresh(rt);
  const res = NextResponse.json({ accessToken: access });
  setAuthCookies(res, access, refresh);
  return res;
});
