const transliteration: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

export function slugify(value: string): string {
  const transliterated = Array.from(value.toLowerCase())
    .map((character) => transliteration[character] ?? character)
    .join('');

  return (
    transliterated
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'item'
  );
}

export function createUniqueSlug(
  value: string,
  usedSlugs: ReadonlySet<string>,
): string {
  const baseSlug = slugify(value);

  if (!usedSlugs.has(baseSlug)) {
    return baseSlug;
  }

  let suffix = 2;

  while (usedSlugs.has(`${baseSlug}-${suffix}`)) {
    suffix += 1;
  }

  return `${baseSlug}-${suffix}`;
}

export type SlugFixture = {
  id: string;
  name: string;
};

export type ExistingSlugRecord = {
  id: string;
  slug: string;
};

export function createFixtureSlugMap(
  fixtures: readonly SlugFixture[],
  existingRecords: readonly ExistingSlugRecord[],
): Map<string, string> {
  const fixtureIds = new Set(fixtures.map((fixture) => fixture.id));

  const usedSlugs = new Set(
    existingRecords
      .filter((record) => !fixtureIds.has(record.id))
      .map((record) => record.slug),
  );

  const result = new Map<string, string>();

  for (const fixture of fixtures) {
    const slug = createUniqueSlug(fixture.name, usedSlugs);

    usedSlugs.add(slug);
    result.set(fixture.id, slug);
  }

  return result;
}

export async function upsertNamedFixtures<T>(
  fixtures: readonly { name: string; data: T }[],
  getId: (name: string) => string,
  upsert: (id: string, data: T) => Promise<unknown>,
): Promise<void> {
  for (const fixture of fixtures) {
    await upsert(getId(fixture.name), fixture.data);
  }
}
