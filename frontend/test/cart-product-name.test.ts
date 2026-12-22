import assert from 'node:assert/strict';
import test from 'node:test';
import { cartProductName } from '../src/lib/cartProductName.ts';

test('cart translations use the catalog fallback, including blank translations', () => {
  const product = { name: 'Диван', nameKy: '  Диван KY  ', nameEn: 'Sofa' };
  assert.equal(cartProductName(product, 'ru'), 'Диван');
  assert.equal(cartProductName(product, 'ky'), 'Диван KY');
  assert.equal(cartProductName(product, 'en'), 'Sofa');
  assert.equal(cartProductName({ ...product, nameKy: '   ' }, 'ky'), 'Диван');
  assert.equal(cartProductName({ name: 'Диван' }, 'en'), 'Диван');
  assert.equal(cartProductName(product, 'unknown'), 'Диван');
});
