import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  absoluteImageUrl,
  buildAlternates,
  canonicalCatalogQuery,
  localizedPath,
  normalizeSiteUrl,
  readCatalogQuery,
  toDescription,
} from '../src/lib/seo/core.ts';

const locales = { locales: ['ru', 'ky', 'en'], defaultLocale: 'ru' } as const;
const site = 'https://shop.example.com';

test('site URL is an http(s) origin and never localhost unless allowed', () => {
  assert.equal(normalizeSiteUrl('https://shop.example.com/'), site);
  assert.equal(normalizeSiteUrl('  https://shop.example.com  '), site);
  assert.equal(normalizeSiteUrl(undefined), null);
  assert.equal(normalizeSiteUrl(''), null);
  assert.equal(normalizeSiteUrl('shop.example.com'), null);
  assert.equal(normalizeSiteUrl('ftp://shop.example.com'), null);
  assert.equal(normalizeSiteUrl('https://shop.example.com/ru'), null);
  assert.equal(normalizeSiteUrl('https://shop.example.com/?a=1'), null);
  assert.equal(normalizeSiteUrl('http://localhost:3000'), null);
  assert.equal(normalizeSiteUrl('http://127.0.0.1:3000'), null);
  assert.equal(
    normalizeSiteUrl('http://localhost:3000', { allowLoopback: true }),
    'http://localhost:3000',
  );
});

test('localized paths keep the home page without a trailing slash', () => {
  assert.equal(localizedPath('ru', '/'), '/ru');
  assert.equal(localizedPath('en', '/about'), '/en/about');
  assert.equal(localizedPath('ky', 'catalog/42'), '/ky/catalog/42');
});

test('canonical points to the current locale, hreflang to every locale and x-default', () => {
  const result = buildAlternates(site, 'ky', '/catalog/p1', locales);
  assert.deepEqual(result, {
    canonical: `${site}/ky/catalog/p1`,
    languages: {
      ru: `${site}/ru/catalog/p1`,
      ky: `${site}/ky/catalog/p1`,
      en: `${site}/en/catalog/p1`,
      'x-default': `${site}/ru/catalog/p1`,
    },
  });
  // canonical is one of the language alternatives: they cannot conflict
  assert.equal(result.languages.ky, result.canonical);
});

test('the same canonical query is used in canonical and hreflang', () => {
  const query = new URLSearchParams({ categorySlug: 'sofas', page: '2' });
  const result = buildAlternates(site, 'en', '/', locales, query);
  assert.equal(result.canonical, `${site}/en?categorySlug=sofas&page=2`);
  assert.equal(result.languages.ru, `${site}/ru?categorySlug=sofas&page=2`);
});

test('catalog canonical query keeps content filters only, in a fixed order', () => {
  const query = readCatalogQuery({
    utm_source: 'telegram',
    page: '3',
    sale: '1',
    category: 'sofas',
    limit: '50',
  });
  assert.equal(
    canonicalCatalogQuery(query, query.categorySlug).toString(),
    'categorySlug=sofas&sale=true&page=3',
  );
});

test('catalog canonical query drops page 1, invalid pages and omitted filters', () => {
  for (const params of [
    {},
    { page: '1' },
    { page: '0' },
    { page: 'abc' },
    { page: '1.5' },
    { sale: undefined, new: [], hit: undefined },
  ]) {
    assert.equal(
      canonicalCatalogQuery(readCatalogQuery(params), undefined).toString(),
      '',
    );
  }
});

test('catalog canonical query keeps explicit false filters', () => {
  // /catalog?sale=false lists non-sale products: it is not the same page as /catalog
  const query = readCatalogQuery({ sale: 'false' });
  assert.equal(query.sale, false);
  assert.equal(readCatalogQuery({}).sale, undefined);
  assert.equal(
    canonicalCatalogQuery(query, undefined).toString(),
    'sale=false',
  );
  assert.equal(
    canonicalCatalogQuery(
      readCatalogQuery({
        hit: '0',
        new: 'no',
        sale: '1',
        categorySlug: 'sofas',
      }),
      'sofas',
    ).toString(),
    'categorySlug=sofas&sale=true&new=false&hit=false',
  );
});

test('explicit false filters are kept in canonical and every hreflang', () => {
  const query = canonicalCatalogQuery(
    readCatalogQuery({ sale: 'false', page: '2', utm_source: 'tg' }),
    undefined,
  );
  const result = buildAlternates(site, 'en', '/catalog', locales, query);
  assert.equal(result.canonical, `${site}/en/catalog?sale=false&page=2`);
  for (const locale of ['ru', 'ky', 'en'] as const) {
    assert.equal(
      result.languages[locale],
      `${site}/${locale}/catalog?sale=false&page=2`,
    );
  }
  assert.equal(
    result.languages['x-default'],
    `${site}/ru/catalog?sale=false&page=2`,
  );
});

test('catalog query uses the first of repeated values and the resolved slug', () => {
  const query = readCatalogQuery({
    categoryId: 'uuid-1',
    new: ['true', 'false'],
  });
  assert.equal(query.categoryId, 'uuid-1');
  assert.equal(query.categorySlug, undefined);
  // categoryId is replaced by the slug of the category it names
  assert.equal(
    canonicalCatalogQuery(query, 'tables').toString(),
    'categorySlug=tables&new=true',
  );
});

test('descriptions are plain text, cut at a word with an ellipsis', () => {
  assert.equal(toDescription(null), '');
  assert.equal(toDescription('   '), '');
  assert.equal(
    toDescription('<p>Диван   «Милан»\n& кресло</p>'),
    'Диван «Милан» & кресло',
  );
  const long = 'Слово '.repeat(60);
  const result = toDescription(long);
  assert.ok(result.length <= 160, `${result.length} characters`);
  assert.ok(result.endsWith('Слово…'), result);
});

test('image URLs are absolute http(s) or nothing', () => {
  assert.equal(
    absoluteImageUrl('https://cdn.example.com/a.jpg', null),
    'https://cdn.example.com/a.jpg',
  );
  assert.equal(
    absoluteImageUrl('/static/products/a b.jpg', 'https://api.example.com'),
    'https://api.example.com/static/products/a%20b.jpg',
  );
  assert.equal(absoluteImageUrl('/static/a.jpg', null), null);
  assert.equal(absoluteImageUrl('', 'https://api.example.com'), null);
  assert.equal(absoluteImageUrl(null, 'https://api.example.com'), null);
  assert.equal(
    absoluteImageUrl('data:image/png;base64,AAAA', 'https://api.example.com'),
    null,
  );
});

test('SEO texts exist in every locale with the same keys and placeholders', () => {
  type Tree = { [key: string]: string | Tree };
  const read = (locale: string) =>
    (
      JSON.parse(readFileSync(`src/messages/${locale}.json`, 'utf8')) as {
        Seo: Tree;
      }
    ).Seo;
  const flatten = (tree: Tree, prefix = ''): Record<string, string> =>
    Object.fromEntries(
      Object.entries(tree).flatMap(([key, value]) =>
        typeof value === 'string'
          ? [[`${prefix}${key}`, value]]
          : Object.entries(flatten(value, `${prefix}${key}.`)),
      ),
    );
  const placeholders = (text: string) =>
    [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

  const ru = flatten(read('ru'));
  for (const locale of ['ky', 'en']) {
    const other = flatten(read(locale));
    assert.deepEqual(Object.keys(other).sort(), Object.keys(ru).sort(), locale);
    for (const [key, text] of Object.entries(other)) {
      assert.ok(text.trim(), `${locale}: ${key} is empty`);
      assert.deepEqual(
        placeholders(text),
        placeholders(ru[key]),
        `${locale}: ${key}`,
      );
    }
  }
  // descriptions differ between pages, so pages do not share one text
  const descriptions = Object.entries(ru).filter(([key]) =>
    /description$/i.test(key),
  );
  assert.equal(
    new Set(descriptions.map(([, text]) => text)).size,
    descriptions.length,
  );
});
