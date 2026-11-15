import { describe, expect, it } from 'vitest';
import {
  slugify,
  createUniqueSlug,
  createFixtureSlugMap,
  upsertNamedFixtures,
} from './seed-utils.js';

describe('slugify', () => {
  it('converts product names into readable slugs', () => {
    expect(slugify('Warmth Sofa')).toBe('warmth-sofa');
    expect(slugify('Office Chair')).toBe('office-chair');
  });

  it('transliterates Russian characters', () => {
    expect(slugify('Диван угловой')).toBe('divan-uglovoy');
  });

  it('removes unnecessary separators', () => {
    expect(slugify('  Office   Chair!!  ')).toBe(
      'office-chair',
    );
  });

  it('returns a fallback for empty values', () => {
    expect(slugify('!!!')).toBe('item');
  });
});

describe('createUniqueSlug', () => {
  it('returns the original slug when it is available', () => {
    const usedSlugs = new Set<string>();

    expect(
      createUniqueSlug('Office Chair', usedSlugs),
    ).toBe('office-chair');
  });

  it('adds a numeric suffix when a slug is occupied', () => {
    const usedSlugs = new Set([
      'office-chair',
    ]);

    expect(
      createUniqueSlug('Office Chair', usedSlugs),
    ).toBe('office-chair-2');
  });

  it('finds the next available suffix', () => {
    const usedSlugs = new Set([
      'office-chair',
      'office-chair-2',
      'office-chair-3',
    ]);

    expect(
      createUniqueSlug('Office Chair', usedSlugs),
    ).toBe('office-chair-4');
  });

  it('does not modify the original set', () => {
    const usedSlugs = new Set([
      'office-chair',
    ]);

    createUniqueSlug('Office Chair', usedSlugs);

    expect(usedSlugs.size).toBe(1);
  });

  it('produces the same result for the same input and occupied slugs', () => {
    const usedSlugs = new Set([
      'office-chair',
    ]);

    const first = createUniqueSlug(
      'Office Chair',
      usedSlugs,
    );

    const second = createUniqueSlug(
      'Office Chair',
      usedSlugs,
    );

    expect(first).toBe(second);
  });
});

describe('createFixtureSlugMap', () => {
  it('handles collisions with existing database records', () => {
    const result = createFixtureSlugMap(
      [
        { id: 'demo-chair', name: 'Office Chair' },
      ],
      [
        { id: 'admin-chair', slug: 'office-chair' },
      ],
    );

    expect(result.get('demo-chair')).toBe('office-chair-2');
  });

  it('ignores previous slugs of the same demo fixtures', () => {
    const result = createFixtureSlugMap(
      [
        { id: 'demo-chair', name: 'Office Chair' },
      ],
      [
        { id: 'demo-chair', slug: 'office-chair-5' },
      ],
    );

    expect(result.get('demo-chair')).toBe('office-chair');
  });

  it('handles collisions between demo fixtures deterministically', () => {
    const fixtures = [
      { id: 'chair-1', name: 'Office Chair' },
      { id: 'chair-2', name: 'Office Chair' },
      { id: 'chair-3', name: 'Office Chair' },
    ];

    const first = createFixtureSlugMap(fixtures, []);
    const second = createFixtureSlugMap(fixtures, []);

    expect(first.get('chair-1')).toBe('office-chair');
    expect(first.get('chair-2')).toBe('office-chair-2');
    expect(first.get('chair-3')).toBe('office-chair-3');
    expect(second).toEqual(first);
  });

  it('does not modify existing database records', () => {
    const existing = [
      { id: 'admin-chair', slug: 'office-chair' },
    ];

    createFixtureSlugMap(
      [{ id: 'demo-chair', name: 'Office Chair' }],
      existing,
    );

    expect(existing).toEqual([
      { id: 'admin-chair', slug: 'office-chair' },
    ]);
  });
});

describe('upsertNamedFixtures', () => {
  it('preserves admin banners and does not duplicate demo banners on rerun', async () => {
    const records = new Map([
      [
        'admin-banner',
        {
          id: 'admin-banner',
          title: 'Admin banner',
        },
      ],
    ]);

    const fixtures = [
      {
        name: 'banner-living',
        data: { title: 'Living room' },
      },
      {
        name: 'banner-dining',
        data: { title: 'Dining room' },
      },
    ];

    const upsert = async (
      id: string,
      data: { title: string },
    ) => {
      records.set(id, {
        id,
        ...data,
      });
    };

    const getId = (name: string) => `demo-${name}`;

    await upsertNamedFixtures(fixtures, getId, upsert);

    expect(records.has('admin-banner')).toBe(true);
    expect(records.size).toBe(3);

    await upsertNamedFixtures(fixtures, getId, upsert);

    expect(records.has('admin-banner')).toBe(true);
    expect(records.size).toBe(3);
    expect(records.get('demo-banner-living')).toEqual({
      id: 'demo-banner-living',
      title: 'Living room',
    });
  });
});
