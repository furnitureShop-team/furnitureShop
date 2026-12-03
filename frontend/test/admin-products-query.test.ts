import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAdminProductsHref,
  changeAdminProductsQuery,
  getValidAdminProductsPage,
  readAdminProductsQuery,
  type AdminProductsQuery,
} from '../src/lib/adminProductsQuery.ts';

test('keeps the filter and size when navigating and reopening a page', () => {
  const current = readAdminProductsQuery('page=2&limit=10&status=active');
  const next = changeAdminProductsQuery(current, { page: 3 });
  const href = buildAdminProductsHref(next);

  assert.equal(href, '/admin/products?page=3&limit=10&status=active');
  assert.deepEqual(readAdminProductsQuery(href.split('?')[1]), next);
});

test('changing the filter or size resets the page', () => {
  const current: AdminProductsQuery = { page: 4, limit: 25, status: 'active' };

  assert.deepEqual(changeAdminProductsQuery(current, { limit: 50 }), {
    page: 1,
    limit: 50,
    status: 'active',
  });
  assert.deepEqual(changeAdminProductsQuery(current, { status: 'inactive' }), {
    page: 1,
    limit: 25,
    status: 'inactive',
  });
});

test('uses safe defaults for invalid query parameters', () => {
  assert.deepEqual(readAdminProductsQuery('page=0&limit=101&status=wrong'), {
    page: 1,
    limit: 25,
    status: 'all',
  });
});

test('returns to an existing page when the last matching row is removed', () => {
  assert.equal(getValidAdminProductsPage(3, 2), 2);
  assert.equal(getValidAdminProductsPage(2, 0), 1);
  assert.equal(getValidAdminProductsPage(2, 4), 2);
});
