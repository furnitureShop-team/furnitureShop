import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import {
  buildPublicProductsUrl,
  fetchPublicProductsPage,
  PublicProductsApiError,
} from '../src/lib/publicProductsApi.ts';

const originalFetch = globalThis.fetch;
const emptyPage = { data: [], total: 0, page: 1, limit: 25, totalPages: 0 };
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('encodes literal search once and retains locale, false flags and pagination', () => {
  const url = new URL(
    buildPublicProductsUrl(
      {
        search: '  Өрүк %_ \\ + &  ',
        locale: 'ky',
        categorySlug: 'chairs',
        categoryId: 'child',
        sale: false,
        new: true,
        hit: false,
        page: 2,
        limit: 10,
      },
      'https://api.example/',
    ),
  );
  assert.equal(url.pathname, '/products');
  assert.equal(url.searchParams.get('search'), 'Өрүк %_ \\ + &');
  assert.equal(url.searchParams.get('q'), null);
  assert.equal(url.searchParams.get('locale'), 'ky');
  assert.equal(url.searchParams.get('sale'), 'false');
  assert.equal(url.searchParams.get('new'), 'true');
  assert.equal(url.searchParams.get('hit'), 'false');
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(url.searchParams.get('limit'), '10');
  assert.equal(url.searchParams.get('categorySlug'), 'chairs');
  assert.equal(url.searchParams.get('categoryId'), 'child');
});

test('omits whitespace-only search and uses the same-origin API by default', () => {
  assert.equal(buildPublicProductsUrl(), '/api/products');
  assert.equal(buildPublicProductsUrl({ search: '  ' }), '/api/products');
});

test('search bypasses cache while regular catalogue retains 60 second revalidation', async () => {
  const requests: RequestInit[] = [];
  globalThis.fetch = async (_, options) => {
    requests.push(options!);
    return Response.json(emptyPage);
  };
  await fetchPublicProductsPage({ search: 'sofa' });
  await fetchPublicProductsPage({ search: ' ' });
  assert.equal(requests[0].cache, 'no-store');
  assert.equal(requests[0].next, undefined);
  assert.deepEqual(requests[1].next, { revalidate: 60 });
  assert.equal(requests[1].cache, undefined);
});

for (const search of ['a', 'a'.repeat(101), 'so\u0000fa']) {
  test(`rejects invalid search before fetching: ${JSON.stringify(search)}`, async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return Response.json(emptyPage);
    };
    await assert.rejects(
      fetchPublicProductsPage({ search }),
      (error: unknown) =>
        error instanceof PublicProductsApiError &&
        error.kind === 'validation' &&
        error.status === 400,
    );
    assert.equal(calls, 0);
  });
}

for (const [status, kind] of [
  [400, 'validation'],
  [429, 'rateLimit'],
  [500, 'server'],
  [503, 'server'],
] as const) {
  test(`preserves HTTP ${status} as ${kind}, not an empty result`, async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      return new Response(null, { status });
    };
    await assert.rejects(
      fetchPublicProductsPage({ search: 'sofa' }),
      (error: unknown) =>
        error instanceof PublicProductsApiError &&
        error.status === status &&
        error.kind === kind,
    );
    assert.equal(calls, 1);
  });
}

for (const [header, expected] of [
  ['12', 12_000],
  ['invalid', 60_000],
  ['-1', 60_000],
  ['1.5', 60_000],
  ['', 60_000],
  [null, 60_000],
] as const) {
  test(`interprets Retry-After ${JSON.stringify(header)} without automatically retrying`, async () => {
    globalThis.fetch = async () =>
      new Response(null, {
        status: 429,
        headers: header === null ? {} : { 'retry-after': header },
      });
    await assert.rejects(
      fetchPublicProductsPage({ search: 'sofa' }),
      (error: unknown) =>
        error instanceof PublicProductsApiError &&
        error.retryAfterMs === expected,
    );
  });
}

test('supports HTTP-date Retry-After', async (context) => {
  const now = Date.UTC(2026, 11, 11, 12);
  context.mock.method(Date, 'now', () => now);
  globalThis.fetch = async () =>
    new Response(null, {
      status: 429,
      headers: { 'retry-after': new Date(now + 30_000).toUTCString() },
    });
  await assert.rejects(
    fetchPublicProductsPage({ search: 'sofa' }),
    (error: unknown) =>
      error instanceof PublicProductsApiError && error.retryAfterMs === 30_000,
  );
});

test('keeps network failure distinct from HTTP errors', async () => {
  globalThis.fetch = async () => {
    throw new TypeError('offline');
  };
  await assert.rejects(
    fetchPublicProductsPage({ search: 'sofa' }),
    (error: unknown) =>
      error instanceof PublicProductsApiError &&
      error.kind === 'network' &&
      error.status === 0,
  );
});

test('does not request an already aborted search', async () => {
  const controller = new AbortController();
  const reason = new Error('superseded');
  controller.abort(reason);
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json(emptyPage);
  };
  await assert.rejects(
    fetchPublicProductsPage({ search: 'sofa' }, { signal: controller.signal }),
    (error: unknown) => error === reason,
  );
  assert.equal(calls, 0);
});

test('passes cancellation through and rejects late responses after cancellation', async () => {
  const controller = new AbortController();
  const deferred = Promise.withResolvers<Response>();
  let receivedSignal: AbortSignal | null | undefined;
  globalThis.fetch = async (_, options) => {
    receivedSignal = options?.signal;
    return deferred.promise;
  };
  const pending = fetchPublicProductsPage(
    { search: 'sofa' },
    { signal: controller.signal },
  );
  assert.equal(receivedSignal, controller.signal);
  const reason = new Error('new search started');
  controller.abort(reason);
  deferred.resolve(Response.json(emptyPage));
  await assert.rejects(pending, (error: unknown) => error === reason);
});

for (const payload of [
  [],
  { data: [] },
  { ...emptyPage, total: -1 },
  { ...emptyPage, total: 1.5 },
  { ...emptyPage, limit: 101 },
  { ...emptyPage, page: 0 },
  { ...emptyPage, totalPages: 1 },
]) {
  test(`rejects malformed result metadata: ${JSON.stringify(payload)}`, async () => {
    globalThis.fetch = async () => Response.json(payload);
    await assert.rejects(
      fetchPublicProductsPage({ search: 'sofa' }),
      (error: unknown) =>
        error instanceof PublicProductsApiError && error.status === 502,
    );
  });
}

test('rejects invalid JSON as a server response error', async () => {
  globalThis.fetch = async () => new Response('not-json');
  await assert.rejects(
    fetchPublicProductsPage({ search: 'sofa' }),
    (error: unknown) =>
      error instanceof PublicProductsApiError && error.status === 502,
  );
});

test('keeps empty and out-of-range successful pages as successful results', async () => {
  const page = { data: [], total: 2, page: 3, limit: 1, totalPages: 2 };
  globalThis.fetch = async () => Response.json(page);
  assert.deepEqual(
    await fetchPublicProductsPage({ search: 'sofa', page: 3, limit: 1 }),
    page,
  );
});

test('accepts matching products with the public product shape', async () => {
  const product = {
    id: 'chair',
    name: 'Chair',
    slug: 'chair',
    description: null,
    price: '100.00',
    oldPrice: null,
    currency: 'KGS',
    stock: 2,
    characteristics: null,
    isNew: false,
    isHit: false,
    isSale: false,
    categoryId: 'chairs',
    createdAt: '2026-12-11',
    updatedAt: '2026-12-11',
    category: { id: 'chairs', name: 'Chairs', slug: 'chairs' },
    images: [],
  };
  const page = { data: [product], total: 1, page: 1, limit: 25, totalPages: 1 };
  globalThis.fetch = async () => Response.json(page);
  assert.deepEqual(await fetchPublicProductsPage({ search: 'chair' }), page);
});

for (const item of [
  null,
  'chair',
  {},
  { id: 'chair', name: 'Chair', category: null },
]) {
  test(`rejects unusable product records: ${JSON.stringify(item)}`, async () => {
    globalThis.fetch = async () =>
      Response.json({
        data: [item],
        total: 1,
        page: 1,
        limit: 25,
        totalPages: 1,
      });
    await assert.rejects(
      fetchPublicProductsPage({ search: 'chair' }),
      (error: unknown) =>
        error instanceof PublicProductsApiError && error.status === 502,
    );
  });
}
