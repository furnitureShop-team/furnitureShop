import { readFileSync } from 'node:fs';
import { demoProductNamesKy } from './catalog-names.ts';

describe('Kyrgyz demo catalog names', () => {
  it('covers every demo product with Cyrillic text instead of English fixture IDs', () => {
    const source = readFileSync(
      new URL('./catalog.ts', import.meta.url),
      'utf8',
    );
    const products = source
      .split('const products =')[1]!
      .split('const legacyProductSlugNames')[0]!;
    const keys = [...products.matchAll(/\[\s*'([^']+)',\s*'[^']+'/g)].map(
      (match) => match[1],
    );
    expect(keys).toHaveLength(50);
    for (const key of keys) {
      expect(demoProductNamesKy[key!]).toMatch(/[А-Яа-яӨөҮүҢң]/);
      expect(demoProductNamesKy[key!]).not.toMatch(/[a-z]/i);
    }
  });
});
