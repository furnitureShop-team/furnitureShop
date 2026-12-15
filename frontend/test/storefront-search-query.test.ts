import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStorefrontSearchHref,
  changeStorefrontSearchQuery,
  getSearchTextIssue,
  readStorefrontSearchQuery,
  toPublicProductFilters,
} from '../src/lib/storefrontSearchQuery.ts';

test('round-trips query, category, false flags and pagination through the URL', () => {
  const { query, issue } = readStorefrontSearchQuery(
    'q=%20Диван%20%25_%20&categorySlug=chairs&categoryId=child&sale=0&new=1&hit=false&page=3&limit=10',
  );
  assert.equal(issue, null);
  assert.equal(query.q, 'Диван %_');
  assert.equal(query.sale, false);
  assert.equal(query.new, true);
  assert.equal(query.hit, false);
  const href = buildStorefrontSearchHref(query);
  assert.equal(href.split('?')[0], '/search');
  assert.deepEqual(readStorefrontSearchQuery(href.split('?')[1]).query, query);
});

test('changing the query resets the page and keeps all filters', () => {
  const { query } = readStorefrontSearchQuery(
    'q=chair&page=5&limit=10&categorySlug=chairs&sale=false',
  );
  const next = changeStorefrontSearchQuery(query, { q: '  table  ' });
  assert.deepEqual(next, { ...query, q: 'table', page: 1 });
  assert.deepEqual(changeStorefrontSearchQuery(query, { page: 6 }), {
    ...query,
    page: 6,
  });
  assert.equal(changeStorefrontSearchQuery(query, { q: ' chair ' }).page, 5);
});

test('changing category, flags or page size resets pagination', () => {
  const { query } = readStorefrontSearchQuery('q=chair&page=5');
  for (const update of [
    { categoryId: 'other' },
    { categorySlug: 'beds' },
    { sale: true },
    { new: false },
    { hit: true },
    { limit: 50 },
  ]) {
    assert.equal(changeStorefrontSearchQuery(query, update).page, 1);
  }
});

test('clearing search returns to the filtered catalogue on page one', () => {
  const { query } = readStorefrontSearchQuery(
    'q=chair&sale=false&categorySlug=chairs&limit=10&page=4',
  );
  const href = buildStorefrontSearchHref(
    changeStorefrontSearchQuery(query, { q: ' ' }),
  );
  const url = new URL(href, 'https://shop.example');
  assert.equal(url.pathname, '/catalog');
  assert.equal(url.searchParams.has('q'), false);
  assert.equal(url.searchParams.has('search'), false);
  assert.equal(url.searchParams.get('sale'), 'false');
  assert.equal(url.searchParams.get('categorySlug'), 'chairs');
  assert.equal(url.searchParams.get('page'), '1');
});

test('reads legacy catalogue search and category aliases', () => {
  const { query, issue } = readStorefrontSearchQuery(
    'search=sofa&category=beds&hit=1',
    'search',
  );
  assert.equal(issue, null);
  assert.equal(query.q, 'sofa');
  assert.equal(query.categorySlug, 'beds');
  assert.equal(query.hit, true);
  assert.equal(
    readStorefrontSearchQuery('categorySlug=chairs&category=beds').query
      .categorySlug,
    'chairs',
  );
});

for (const locale of ['ru', 'ky', 'en'] as const) {
  test(`preserves query and locale ${locale} without allowing a redirect URL`, () => {
    const { query } = readStorefrontSearchQuery(
      'q=javascript%3Aalert(1)&sale=1',
    );
    const url = new URL(
      buildStorefrontSearchHref(query, locale),
      'https://shop.example',
    );
    assert.equal(url.origin, 'https://shop.example');
    assert.equal(url.pathname, `/${locale}/search`);
    assert.equal(url.searchParams.get('q'), 'javascript:alert(1)');
    assert.deepEqual(toPublicProductFilters(query, locale), {
      page: 1,
      limit: 25,
      categoryId: undefined,
      categorySlug: undefined,
      sale: true,
      new: undefined,
      hit: undefined,
      search: query.q,
      locale,
    });
  });
}

test('uses safe pagination defaults for malformed or overflowing URLs', () => {
  for (const source of [
    'page=0&limit=101',
    'page=1e3&limit=-1',
    'page=999999999999999999999999',
    'page=2147483648&limit=100',
  ]) {
    const { query } = readStorefrontSearchQuery(source);
    assert.equal(query.page, 1);
    assert.ok(query.limit >= 1 && query.limit <= 100);
  }
});

for (const source of [
  'q=chair&q=table',
  'q=so%00fa',
  'q=chair&sale=yes',
  'q=chair&new=',
  'q=chair&hit=1&hit=0',
  'categoryId=a%00b',
  'page=1&page=2',
]) {
  test(`rejects ambiguous or invalid URL state: ${source}`, () => {
    assert.equal(readStorefrontSearchQuery(source).issue, 'invalid');
  });
}

test('validates trimmed length in Unicode code points and rejects actual NUL only', () => {
  assert.equal(getSearchTextIssue(' '), null);
  assert.equal(getSearchTextIssue(' a '), 'tooShort');
  assert.equal(getSearchTextIssue('a'.repeat(101)), 'tooLong');
  assert.equal(getSearchTextIssue('  ' + 'a'.repeat(100) + '  '), null);
  assert.equal(getSearchTextIssue('😀'), 'tooShort');
  assert.equal(getSearchTextIssue('😀'.repeat(100)), null);
  assert.equal(getSearchTextIssue('so\u0000fa'), 'invalid');
  assert.equal(getSearchTextIssue(String.raw`so\u0000fa`), null);
  assert.equal(getSearchTextIssue(['chair', 'table']), 'invalid');
});
