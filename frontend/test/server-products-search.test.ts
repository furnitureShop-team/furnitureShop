import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { getProducts, getProductsPage } from '../src/lib/serverApi.ts';
import { PublicProductsApiError } from '../src/lib/publicProductsApi.ts';

const originalFetch = globalThis.fetch;
const emptyPage = { data: [], total: 0, page: 1, limit: 25, totalPages: 0 };
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('server product helper sends search to the internal API without persistent cache', async () => {
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, '/products');
    assert.equal(url.searchParams.get('search'), 'диван %_');
    assert.equal(url.searchParams.get('locale'), 'ru');
    assert.equal(url.searchParams.get('sale'), 'false');
    assert.equal(options?.cache, 'no-store');
    assert.equal(options?.next, undefined);
    return Response.json(emptyPage);
  };
  assert.deepEqual(
    await getProductsPage({
      search: '  диван %_  ',
      locale: 'ru',
      sale: false,
    }),
    emptyPage,
  );
});

test('ordinary product listing retains revalidation and the getProducts array contract', async () => {
  globalThis.fetch = async (input, options) => {
    assert.equal(new URL(String(input)).searchParams.has('search'), false);
    assert.deepEqual(options?.next, { revalidate: 60 });
    return Response.json(emptyPage);
  };
  assert.deepEqual(await getProducts(), []);
});

test('server helper retains status and retry delay for search page error handling', async () => {
  globalThis.fetch = async () =>
    new Response(null, { status: 429, headers: { 'retry-after': '20' } });
  await assert.rejects(
    getProductsPage({ search: 'sofa' }),
    (error: unknown) =>
      error instanceof PublicProductsApiError &&
      error.status === 429 &&
      error.retryAfterMs === 20_000,
  );
});
