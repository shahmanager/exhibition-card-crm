import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Route convenience only: API guards and server layouts remain the security boundary.
 *
 * Do not validate the token through a public self-request here. On Cloudflare/OpenNext,
 * that nested request can fail even while the browser can call `/api/auth/me`, causing a
 * valid login to bounce straight back to `/login`. The desk layout validates manager
 * sessions, and every data API independently requires the appropriate authenticated role.
 */
export function middleware(request: NextRequest) {
  const token = request.cookies.get('session')?.value;

  if (!token) {
    const login = new URL('/login', request.url);
    login.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(login);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/capture/:path*'],
};
