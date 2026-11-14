import { isIP } from 'node:net';
import { routing } from './i18n/routing';
import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';

const intlMiddleware = createMiddleware(routing);

export default function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname === '/api' ||
    request.nextUrl.pathname.startsWith('/api/')
  ) {
    const requestHeaders = new Headers(request.headers);
    const clientIp = request.headers.get('x-real-ip')?.trim();

    if (clientIp && isIP(clientIp)) {
      requestHeaders.set('x-forwarded-for', clientIp);
    } else {
      requestHeaders.delete('x-forwarded-for');
    }

    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: ['/api/:path*', '/((?!api|trpc|_next|_vercel|.*\\..*).*)'],
};
