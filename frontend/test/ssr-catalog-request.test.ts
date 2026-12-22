import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getSsrCatalogConfig,
  getSsrCatalogHeaders,
} from '../src/lib/ssrCatalogRequest.ts';
import { fetchPublicProductsPage } from '../src/lib/publicProductsApi.ts';

const env = {
  SSR_API_URL: 'http://api:3001',
  SSR_CATALOG_SECRET: 'test-ssr-secret-with-at-least-32-bytes',
  INGRESS_SHARED_SECRET: 'test-ingress-secret',
};
const config = getSsrCatalogConfig(env)!;

test('SSR routing is optional, validated, and reads runtime configuration', () => {
  assert.equal(getSsrCatalogConfig({}), undefined);
  assert.equal(config.baseUrl, 'http://api:3001');
  assert.equal(
    getSsrCatalogConfig({ ...env, SSR_API_URL: 'http://other-api:3001/' })
      ?.baseUrl,
    'http://other-api:3001',
  );
  for (const overrides of [
    { SSR_CATALOG_SECRET: '' },
    { SSR_CATALOG_SECRET: 'short' },
    { SSR_CATALOG_SECRET: ` ${env.SSR_CATALOG_SECRET}` },
    { INGRESS_SHARED_SECRET: '' },
    { SSR_API_URL: '' },
    { SSR_API_URL: 'ftp://api' },
    { SSR_API_URL: 'http://api/path' },
    { SSR_API_URL: 'http://user:password@api' },
    { SSR_API_URL: 'http://api?query=1' },
  ])
    assert.throws(() => getSsrCatalogConfig({ ...env, ...overrides }));
});

test('only ingress-authenticated single IPv4/IPv6 addresses are forwarded', () => {
  for (const ip of ['203.0.113.10', '2001:db8::1', '::ffff:203.0.113.10']) {
    assert.deepEqual(
      getSsrCatalogHeaders(
        new Headers({
          'x-ingress-proxy-secret': env.INGRESS_SHARED_SECRET,
          'x-real-ip': ip,
          authorization: 'must-not-forward',
          cookie: 'must-not-forward',
          'x-ssr-client-ip': '198.51.100.1',
          'x-ssr-catalog-secret': 'caller-value',
        }),
        config,
      ),
      { 'x-ssr-client-ip': ip, 'x-ssr-catalog-secret': env.SSR_CATALOG_SECRET },
    );
  }
  const invalidHeaders: Record<string, string>[] = [
    {},
    { 'x-real-ip': '203.0.113.10' },
    { 'x-ingress-proxy-secret': 'wrong', 'x-real-ip': '203.0.113.10' },
    {
      'x-ingress-proxy-secret': env.INGRESS_SHARED_SECRET,
      'x-forwarded-for': '203.0.113.10',
    },
    ...['invalid', '203.0.113.10, 203.0.113.11', '203.0.113.10:3000'].map(
      (ip) => ({
        'x-ingress-proxy-secret': env.INGRESS_SHARED_SECRET,
        'x-real-ip': ip,
      }),
    ),
  ];
  for (const values of invalidHeaders)
    assert.deepEqual(getSsrCatalogHeaders(new Headers(values), config), {});
});

test('visitor-specific catalog requests bypass the shared Next.js data cache', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), 'http://api:3001/products');
    assert.equal(options?.cache, 'no-store');
    assert.equal(options?.next, undefined);
    assert.deepEqual(options?.headers, { 'x-ssr-client-ip': '203.0.113.10' });
    return Response.json({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });
  };
  try {
    await fetchPublicProductsPage(
      {},
      {
        baseUrl: config.baseUrl,
        noStore: true,
        headers: { 'x-ssr-client-ip': '203.0.113.10' },
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
