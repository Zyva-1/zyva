import type { NextResponse } from 'next/server';

const base = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.NODE_ENV === 'production', path: '/' };

export function setAuthCookies(res: NextResponse, access: string, refresh: string) {
  res.cookies.set('zyva_at', access, { ...base, maxAge: 15 * 60 });
  res.cookies.set('zyva_s', '1', { ...base, httpOnly: false, maxAge: 30 * 24 * 3600 }); // session hint for middleware only
  res.cookies.set('zyva_rt', refresh, { ...base, maxAge: 30 * 24 * 3600, path: '/api/v1/auth' });
}
export function clearAuthCookies(res: NextResponse) {
  res.cookies.set('zyva_at', '', { ...base, maxAge: 0 });
  res.cookies.set('zyva_s', '', { ...base, httpOnly: false, maxAge: 0 });
  res.cookies.set('zyva_rt', '', { ...base, maxAge: 0, path: '/api/v1/auth' });
}
