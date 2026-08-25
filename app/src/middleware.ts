import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Route convenience only: API guards remain the security boundary. Calling /api/auth/me
 * here avoids importing the Node/Neon session implementation into the middleware bundle.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get('session')?.value;

  if (!token) {
    const login = new URL('/login', request.url);
    login.searchParams.set('next', pathname);
    return NextResponse.redirect(login);
  }

  try {
    const meUrl = new URL('/api/auth/me', request.url);
    const response = await fetch(meUrl, {
      headers: { cookie: `session=${encodeURIComponent(token)}` },
      cache: 'no-store',
    });
    if (!response.ok) return NextResponse.redirect(new URL('/login', request.url));
    const user = await response.json() as { role?: string };

    // A manager MAY use Collect Mode. The owner works the stand too, and on a busy
    // morning they are the person holding a phone. Sending them to the dashboard when
    // they open the capture screen was wrong. The reverse is not symmetric: a collector
    // still cannot reach any desk route, which is the whole point of the role split
    // (docs/DECISIONS.md D8).
    if (!pathname.startsWith('/capture') && user.role === 'collector') {
      return NextResponse.redirect(new URL('/capture', request.url));
    }
  } catch {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/capture/:path*'],
};
