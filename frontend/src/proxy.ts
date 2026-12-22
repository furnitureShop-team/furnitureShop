import { isIP } from 'node:net';
import { timingSafeEqual } from 'node:crypto';
import { routing } from './i18n/routing';
import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';

const intlMiddleware = createMiddleware(routing);
const apiPathPattern = /^\/api(?:\/|$)/i;
const canonicalApiPathPattern = /^\/api(?:\/|$)/;
const ingressSecretHeader = 'x-ingress-proxy-secret';

function hasValidIngressSecret(request: NextRequest): boolean {
  const expected = process.env.INGRESS_SHARED_SECRET;
  if (!expected) return process.env.NODE_ENV !== 'production';

  const received = request.headers.get(ingressSecretHeader);
  if (!received) return false;

  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(received);
  return (
    expectedBytes.length === receivedBytes.length &&
    timingSafeEqual(expectedBytes, receivedBytes)
  );
}

export default function proxy(request: NextRequest) {
  const warehouseMatch = request.nextUrl.pathname.match(
    /^\/(ru|ky|en)\/warehouse\/?$/,
  );

  if (warehouseMatch) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = `/${warehouseMatch[1]}/admin/warehouse`;

    return NextResponse.redirect(redirectUrl, 308);
  }

  if (apiPathPattern.test(request.nextUrl.pathname)) {
    if (!canonicalApiPathPattern.test(request.nextUrl.pathname)) {
      return new NextResponse(null, { status: 404 });
    }

    if (!hasValidIngressSecret(request)) {
      const status = process.env.NODE_ENV === 'production' ? 503 : 404;
      return new NextResponse(null, { status });
    }

    const requestHeaders = new Headers(request.headers);
    const clientIp = request.headers.get('x-real-ip')?.trim();

    if (clientIp && isIP(clientIp)) {
      requestHeaders.set('x-forwarded-for', clientIp);
    } else {
      requestHeaders.delete('x-forwarded-for');
    }
    requestHeaders.delete(ingressSecretHeader);
    requestHeaders.delete('x-real-ip');
    requestHeaders.delete('x-ssr-catalog-secret');
    requestHeaders.delete('x-ssr-client-ip');

    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: [
    '/:api([aA][pP][iI])/:path*',
    '/((?![aA][pP][iI]|trpc|_next|_vercel|.*\\..*).*)',
  ],
};
