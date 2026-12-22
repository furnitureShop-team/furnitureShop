// Pure SEO helpers: URLs, canonical query, texts and images.
// No Next.js imports here, so they can be unit-tested with node:test.

export interface SeoLocales<L extends string = string> {
  locales: readonly L[];
  defaultLocale: L;
}

/** Open Graph locale for each application locale. */
export const OG_LOCALES: Readonly<Record<string, string>> = {
  ru: 'ru_RU',
  ky: 'ky_KG',
  en: 'en_US',
};

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0']);

/**
 * The public origin of the site (e.g. https://shop.example.com), or null when
 * it is missing or invalid. Loopback hosts are refused unless allowed, so a
 * canonical URL can never point to localhost in production.
 */
export function normalizeSiteUrl(
  value: string | undefined,
  { allowLoopback = false }: { allowLoopback?: boolean } = {},
): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    return null;
  }
  if (!allowLoopback && LOOPBACK_HOSTS.has(url.hostname)) return null;
  return url.origin;
}

/** /{locale} for the home page, /{locale}/path otherwise. */
export function localizedPath(locale: string, path: string): string {
  const clean =
    path === '/' || path === '' ? '' : `/${path.replace(/^\/+/, '')}`;
  return `/${locale}${clean}`;
}

function withQuery(path: string, query?: URLSearchParams): string {
  const search = query?.toString();
  return search ? `${path}?${search}` : path;
}

export interface Alternates {
  canonical: string;
  languages: Record<string, string>;
}

/**
 * Canonical URL of the page in this locale and its language alternatives
 * (every locale of the same page, plus x-default for the default locale).
 * The same normalized query is used everywhere, so canonical and hreflang agree.
 */
export function buildAlternates(
  siteUrl: string,
  locale: string,
  path: string,
  config: SeoLocales,
  query?: URLSearchParams,
): Alternates {
  const urlFor = (target: string) =>
    `${siteUrl}${withQuery(localizedPath(target, path), query)}`;
  const languages: Record<string, string> = {};
  for (const target of config.locales) languages[target] = urlFor(target);
  languages['x-default'] = urlFor(config.defaultLocale);
  return { canonical: urlFor(locale), languages };
}

type SearchParamValue = string | string[] | undefined;

function first(value: SearchParamValue): string | undefined {
  const item = Array.isArray(value) ? value[0] : value;
  const trimmed = item?.trim();
  return trimmed ? trimmed : undefined;
}

function isTrue(value: SearchParamValue): boolean {
  const item = first(value);
  return item === 'true' || item === '1';
}

/**
 * A catalog flag as the API receives it: absent means "no filter", any present
 * value is true for true/1 and false otherwise (sale=false lists non-sale items).
 */
function readFlag(value: SearchParamValue): boolean | undefined {
  return first(value) === undefined ? undefined : isTrue(value);
}

export interface CatalogQuery {
  categorySlug?: string;
  categoryId?: string;
  /** undefined: filter not set; false: explicitly excluded (sale=false). */
  sale?: boolean;
  new?: boolean;
  hit?: boolean;
  page: number;
}

/** Reads the catalog filters the page itself understands. */
export function readCatalogQuery(
  params: Record<string, SearchParamValue>,
): CatalogQuery {
  const page = Number(first(params.page) ?? '1');
  return {
    categorySlug: first(params.categorySlug) ?? first(params.category),
    categoryId: first(params.categoryId),
    sale: readFlag(params.sale),
    new: readFlag(params.new),
    hit: readFlag(params.hit),
    page: Number.isSafeInteger(page) && page >= 1 ? page : 1,
  };
}

/**
 * The canonical catalog query: only parameters that change the content, in a
 * fixed order (categorySlug, sale, new, hit, page > 1). Filters keep explicit
 * true and false values; tracking and unknown parameters, aliases (category,
 * categoryId) and page=1 are dropped.
 */
export function canonicalCatalogQuery(
  query: CatalogQuery,
  categorySlug: string | undefined,
): URLSearchParams {
  const result = new URLSearchParams();
  if (categorySlug) result.set('categorySlug', categorySlug);
  // Explicit false changes the product list, so it stays (normalized to "false").
  for (const key of ['sale', 'new', 'hit'] as const) {
    const value = query[key];
    if (value !== undefined) result.set(key, String(value));
  }
  if (query.page > 1) result.set('page', String(query.page));
  return result;
}

/**
 * Plain text for a meta description: tags removed, whitespace collapsed, cut
 * at a word boundary with an ellipsis. Empty input gives an empty string.
 */
export function toDescription(
  text: string | null | undefined,
  maxLength = 160,
): string {
  const plain = (text ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLength) return plain;
  const cut = plain.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s,.;:–—-]+$/u, '')}…`;
}

/**
 * Absolute http(s) URL of an image, or null. Relative paths are resolved
 * against the asset origin; anything else (data:, empty, invalid) is refused.
 */
export function absoluteImageUrl(
  url: string | null | undefined,
  assetOrigin: string | null,
): string | null {
  const value = url?.trim();
  if (!value) return null;
  try {
    const parsed = assetOrigin ? new URL(value, assetOrigin) : new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}
