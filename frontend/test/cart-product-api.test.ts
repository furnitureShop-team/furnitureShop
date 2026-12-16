import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';

import {
  getGuestCartProduct,
  getPublicProductById,
} from '../src/lib/cartProductApi.ts';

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
    assert.equal(url, 'https://shop.example/api/products/product%2F1');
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

test('localized favorites lookup passes the locale and rejects a slug match for another ID', async () => {
  const product = {
    id: 'chair',
    name: 'Отургуч',
    price: '100',
    currency: 'KGS',
    stock: 3,
  };
  const client = createClient(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.searchParams.get('locale'), 'ky');
    return Response.json(product);
  });
  const { signal } = new AbortController();

  assert.deepEqual(
    await getPublicProductById('chair', 'ky', signal, client),
    product,
  );
  assert.equal(
    await getPublicProductById('chair-slug', 'ky', signal, client),
    null,
  );
});

test('localized favorites lookup propagates rate limits and rejects malformed data', async () => {
  const { signal } = new AbortController();
  await assert.rejects(
    getPublicProductById(
      'chair',
      'en',
      signal,
      createClient(async () => new Response(null, { status: 429 })),
    ),
    (error: unknown) =>
      axios.isAxiosError(error) && error.response?.status === 429,
  );
  await assert.rejects(
    getPublicProductById(
      'chair',
      'en',
      signal,
      createClient(async () => Response.json({ id: 'chair' })),
    ),
    /Invalid public product response/,
  );
});

test('sets a deadline on favorites lookups and preserves the guest cart timeout', async () => {
  const product = {
    id: 'chair',
    name: 'Chair',
    price: '100',
    currency: 'KGS',
    stock: 2,
  };
  const signal = new AbortController().signal;
  const requests: Array<{ timeout: number | undefined; signal: unknown }> = [];
  const client = axios.create({
    adapter: async (config) => {
      requests.push({ timeout: config.timeout, signal: config.signal });
      return {
        data: product,
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    },
  });

  await getPublicProductById('chair', 'en', signal, client);
  await getGuestCartProduct(client, 'chair');
  assert.deepEqual(requests, [
    { timeout: 10_000, signal },
    { timeout: 0, signal: undefined },
  ]);
});
