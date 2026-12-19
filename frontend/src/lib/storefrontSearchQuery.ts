export type SearchLocale = 'ru' | 'ky' | 'en';
export type SearchTextIssue = 'tooShort' | 'tooLong' | 'invalid';

export interface PublicProductFilters {
  search?: string;
  sale?: boolean;
  new?: boolean;
  hit?: boolean;
  categoryId?: string;
  categorySlug?: string;
  page?: number;
  limit?: number;
  locale?: SearchLocale;
}

export interface StorefrontSearchQuery {
  q: string;
  page: number;
  limit: number;
  categoryId?: string;
  categorySlug?: string;
  sale?: boolean;
  new?: boolean;
  hit?: boolean;
}

export function getSearchTextIssue(value: unknown): SearchTextIssue | null {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.includes('\u0000')) return 'invalid';
  const length = Array.from(value.trim()).length;
  if (length === 0) return null;
  if (length < 2) return 'tooShort';
  if (length > 100) return 'tooLong';
  return null;
}

function positiveInteger(raw: string | null, fallback: number, max: number) {
  if (raw === null || !/^\d+$/.test(raw)) return fallback;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 && value <= max
    ? value
    : fallback;
}

export function readStorefrontSearchQuery(
  source: string | URLSearchParams,
  queryKey: 'q' | 'search' = 'q',
): { query: StorefrontSearchQuery; issue: SearchTextIssue | null } {
  const params = new URLSearchParams(source);
  const q = (params.get(queryKey) ?? '').trim();
  let issue = getSearchTextIssue(q);
  const single = (key: string) => {
    const values = params.getAll(key);
    if (values.length > 1) issue = 'invalid';
    const value = values[0];
    if (value?.includes('\u0000')) issue = 'invalid';
    return value || undefined;
  };
  single(queryKey);

  const boolean = (key: string) => {
    const value = single(key);
    if (value === undefined && !params.has(key)) return undefined;
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    issue = 'invalid';
    return undefined;
  };

  const limit = positiveInteger(single('limit') ?? null, 25, 100);
  const page = positiveInteger(
    single('page') ?? null,
    1,
    Math.floor(2_147_483_647 / limit) + 1,
  );
  const categorySlug = single('categorySlug') ?? single('category');
  const query: StorefrontSearchQuery = {
    q,
    page,
    limit,
    categoryId: single('categoryId'),
    categorySlug,
    sale: boolean('sale'),
    new: boolean('new'),
    hit: boolean('hit'),
  };
  return { query, issue };
}

export function changeStorefrontSearchQuery(
  current: StorefrontSearchQuery,
  update: Partial<StorefrontSearchQuery>,
): StorefrontSearchQuery {
  const next = { ...current, ...update };
  next.q = next.q.trim();
  const filterChanged = (
    ['q', 'limit', 'categoryId', 'categorySlug', 'sale', 'new', 'hit'] as const
  ).some((key) => next[key] !== current[key]);
  if (filterChanged) next.page = 1;
  return next;
}

export function toPublicProductFilters(
  query: StorefrontSearchQuery,
  locale: SearchLocale,
): PublicProductFilters {
  const { q, ...filters } = query;
  return { ...filters, search: q.trim() || undefined, locale };
}

// Omit locale when passing this URL to the localized Link/useRouter wrappers.
export function buildStorefrontSearchHref(
  query: StorefrontSearchQuery,
  locale?: SearchLocale,
): string {
  const params = new URLSearchParams();
  const q = query.q.trim();
  if (q) params.set('q', q);
  if (query.categoryId) params.set('categoryId', query.categoryId);
  if (query.categorySlug) params.set('categorySlug', query.categorySlug);
  for (const key of ['sale', 'new', 'hit'] as const) {
    if (query[key] !== undefined) params.set(key, String(query[key]));
  }
  params.set('limit', String(query.limit));
  params.set('page', String(q ? query.page : 1));
  const prefix = locale ? `/${locale}` : '';
  return `${prefix}/${q ? 'search' : 'catalog'}?${params.toString()}`;
}
