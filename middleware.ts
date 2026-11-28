import { NextResponse, type NextRequest } from 'next/server';

/** Protected routes: anything in the app shell needs a session hint cookie (real auth is enforced by the API). */
const PUBLIC = ['/terms', '/privacy', '/support', '/login', '/api', '/_next', '/favicon', '/sw.js', '/manifest.webmanifest', '/icon.svg', '/u/', '/trade/'];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (process.env.NEXT_PUBLIC_DEMO === '1') return NextResponse.next();
  // Extra guard on top of SameSite cookies: a request that changes data must come from our own site. (Requests with no Origin header, like the Helius webhook, are not browser requests.)
  if (pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.headers.get('origin');
    if (origin && new URL(origin).host !== req.headers.get('host')) return NextResponse.json({ code: 'BAD_ORIGIN', detail: 'Cross-site request blocked' }, { status: 403 });
  }
  if (/\.[a-z0-9]+$/i.test(pathname)) return NextResponse.next(); // static files in /public (logo, icons) must load while signed out
  if (pathname === '/') return req.cookies.get('zyva_s') ? NextResponse.redirect(new URL('/home', req.url)) : NextResponse.next(); // landing page when signed out
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();
  if (!req.cookies.get('zyva_s')) {
    const url = new URL('/login', req.url);
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
