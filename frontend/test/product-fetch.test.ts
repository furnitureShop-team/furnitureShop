import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { getProductById } from '../src/lib/serverApi.ts';

const originalFetch: typeof fetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('returns an existing product', async () => {
  const product = {
    id: 'product-1',
    name: 'Sofa',
  };

  const mockFetch: typeof fetch = async (input) => {
    const url = input instanceof Request ? input.url : String(input);

    const { pathname, searchParams } = new URL(url);

    assert.ok(pathname.endsWith('/products/product-1'));
    assert.equal(searchParams.get('locale'), 'ru');

    return Response.json(product);
  };

  globalThis.fetch = mockFetch;

  assert.deepEqual(await getProductById('product-1'), product);
});

test('returns null for HTTP 404', async () => {
  globalThis.fetch = async () => {
    return new Response(null, { status: 404 });
  };

  assert.equal(await getProductById('missing'), null);
});

test('preserves HTTP 500 as an error', async () => {
  globalThis.fetch = async () => {
    return new Response(null, { status: 500 });
  };

  await assert.rejects(getProductById('product-1'), /HTTP 500/);
});

test('preserves network failures', async () => {
  const networkError = new TypeError('Network unavailable');

  globalThis.fetch = async () => {
    throw networkError;
  };

  await assert.rejects(
    getProductById('product-1'),
    (error: unknown) => error === networkError,
  );
});
