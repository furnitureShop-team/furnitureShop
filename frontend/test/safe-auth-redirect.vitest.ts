import { describe, expect, it } from 'vitest';
import { getLocaleFromPath, getSafeReturnPath } from '@/lib/safeAuthRedirect';

describe('safe authentication redirect (F-12)', () => {
  it('detects all active locales', () => {
    expect(getLocaleFromPath('/ru/catalog')).toBe('ru');
    expect(getLocaleFromPath('/ky/cart')).toBe('ky');
    expect(getLocaleFromPath('/en/products')).toBe('en');
  });

  it('keeps a safe return path including query and hash', () => {
    expect(getSafeReturnPath('/ky/cart?offer=1#items', 'ky')).toBe(
      '/ky/cart?offer=1#items',
    );
  });

  it.each([
    ['https://evil.example', 'en'],
    ['//evil.example/path', 'en'],
    ['/ru/cart', 'ky'],
    ['/ky/login', 'ky'],
    ['/en/%2F%2Fevil.example', 'en'],
    ['/en/%252F%252Fevil.example', 'en'],
    ['/en//evil.example', 'en'],
  ] as const)('rejects unsafe return path %s', (path, locale) => {
    expect(getSafeReturnPath(path, locale)).toBe(`/${locale}`);
  });
});
