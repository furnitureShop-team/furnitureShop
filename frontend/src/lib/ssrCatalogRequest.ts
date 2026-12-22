import 'server-only';

import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

type Environment = Record<string, string | undefined>;
export type SsrCatalogConfig = {
  baseUrl: string;
  secret: string;
  ingressSecret: string;
};

export function getSsrCatalogConfig(
  env: Environment,
): SsrCatalogConfig | undefined {
  const secret = env.SSR_CATALOG_SECRET;
  const origin = env.SSR_API_URL;
  if (!secret && !origin) return undefined;
  if (!secret || secret !== secret.trim() || Buffer.byteLength(secret) < 32) {
    throw new Error(
      'SSR_CATALOG_SECRET must contain at least 32 bytes without surrounding whitespace',
    );
  }
  if (!env.INGRESS_SHARED_SECRET) {
    throw new Error('SSR catalog routing requires INGRESS_SHARED_SECRET');
  }
  let url: URL;
  try {
    url = new URL(origin ?? '');
  } catch {
    throw new Error('SSR_API_URL must be an HTTP(S) origin');
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error(
      'SSR_API_URL must be an HTTP(S) origin without path, query or credentials',
    );
  }
  return {
    baseUrl: url.origin,
    secret,
    ingressSecret: env.INGRESS_SHARED_SECRET,
  };
}

export function getSsrCatalogHeaders(
  incoming: Pick<Headers, 'get'>,
  config: SsrCatalogConfig,
): Record<string, string> {
  const received = incoming.get('x-ingress-proxy-secret');
  const ip = incoming.get('x-real-ip');
  if (!received || !ip || !isIP(ip)) return {};
  const expectedBytes = Buffer.from(config.ingressSecret);
  const receivedBytes = Buffer.from(received);
  if (
    expectedBytes.length !== receivedBytes.length ||
    !timingSafeEqual(expectedBytes, receivedBytes)
  )
    return {};
  return { 'x-ssr-catalog-secret': config.secret, 'x-ssr-client-ip': ip };
}
