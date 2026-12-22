import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';

import { getGuestCartProduct } from '../src/lib/cartProductApi.ts';

function createClient(mockFetch: typeof fetch) {
  return axios.create({
    baseURL: 'https://shop.example/api',
    adapter: 'fetch',
    env: { fetch: mockFetch },
  });
}

test('guest cart product lookup uses the same-origin API route', async () => {
  const product = { id: 'product/1', name: 'Sofa' };
  const client = createClient(async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    assert.equal(
      url,
      'https://shop.example/api/products/product%2F1?locale=ru',
    );
    return Response.json(product);
  });

  assert.deepEqual(await getGuestCartProduct(client, product.id), product);
});

test('a missing product does not reject a mixed guest cart lookup', async () => {
  const product = { id: 'available', name: 'Sofa' };
  const client = createClient(async (input) => {
    const url = input instanceof Request ? input.url : String(input);
    return new URL(url).pathname === '/api/products/missing'
      ? new Response(null, { status: 404 })
      : Response.json(product);
  });

  const results = await Promise.all([
    getGuestCartProduct(client, product.id),
    getGuestCartProduct(client, 'missing'),
  ]);

  assert.deepEqual(results, [product, null]);
});

test('guest cart product lookup propagates HTTP 500', async () => {
  const client = createClient(async () => new Response(null, { status: 500 }));

  await assert.rejects(
    getGuestCartProduct(client, 'product-1'),
    (error: unknown) =>
      axios.isAxiosError(error) && error.response?.status === 500,
  );
});
