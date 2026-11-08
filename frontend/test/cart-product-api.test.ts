import test from 'node:test';
import assert from 'node:assert/strict';
import type { AxiosInstance } from 'axios';
import type { Product } from '../src/types/product.ts';
import { getGuestCartProduct } from '../src/lib/cartProductApi.ts';

test('guest cart product lookup uses the same-origin products route', async () => {
  const product = { id: 'product/1', name: 'Sofa' } as Product;
  const requestedUrls: string[] = [];
  const axiosApi = {
    get: async <T>(url: string) => {
      requestedUrls.push(url);
      return { data: product as T };
    },
  } as Pick<AxiosInstance, 'get'>;

  assert.equal(await getGuestCartProduct(axiosApi, product.id), product);
  assert.deepEqual(requestedUrls, ['/products/product%2F1']);
});
