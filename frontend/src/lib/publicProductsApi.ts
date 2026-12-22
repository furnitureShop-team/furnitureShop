import type { ProductPage } from '../types/product.ts';
import {
  getSearchTextIssue,
  type PublicProductFilters,
} from './storefrontSearchQuery.ts';

export type PublicProductsErrorKind =
  'validation' | 'rateLimit' | 'server' | 'network';

export class PublicProductsApiError extends Error {
  readonly status: number;
  readonly kind: PublicProductsErrorKind;
  readonly retryAfterMs: number | undefined;

  constructor(status: number, retryAfterMs?: number) {
    super(
      status === 0
        ? 'Products network request failed'
        : `Products HTTP ${status}`,
    );
    this.name = 'PublicProductsApiError';
    this.status = status;
    this.kind =
      status === 400
        ? 'validation'
        : status === 429
          ? 'rateLimit'
          : status === 0
            ? 'network'
            : 'server';
    this.retryAfterMs = retryAfterMs;
  }
}

export function buildPublicProductsUrl(
  filters: PublicProductFilters = {},
  baseUrl = '/api',
): string {
  if (getSearchTextIssue(filters.search)) throw new PublicProductsApiError(400);
  const params = new URLSearchParams();
  const search = filters.search?.trim();
  if (search) params.set('search', search);
  if (filters.locale) params.set('locale', filters.locale);
  for (const key of ['sale', 'new', 'hit'] as const) {
    if (filters[key] !== undefined) params.set(key, String(filters[key]));
  }
  if (filters.categoryId) params.set('categoryId', filters.categoryId);
  if (filters.categorySlug) params.set('categorySlug', filters.categorySlug);
  if (filters.page !== undefined) params.set('page', String(filters.page));
  if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  const query = params.toString();
  return `${baseUrl.replace(/\/+$/, '')}/products${query ? `?${query}` : ''}`;
}

function retryAfterMilliseconds(value: string | null): number {
  if (value === null || value.trim() === '') return 60_000;
  const normalized = value.trim();
  const seconds = /^\d+$/.test(normalized) ? Number(normalized) : NaN;
  const milliseconds = Number.isFinite(seconds)
    ? seconds * 1000
    : /[a-z]/i.test(normalized)
      ? Date.parse(normalized) - Date.now()
      : NaN;
  return Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 60_000;
}

function isProductPage(value: unknown): value is ProductPage {
  if (typeof value !== 'object' || value === null) return false;
  const page = value as Partial<ProductPage>;
  return (
    Array.isArray(page.data) &&
    page.data.every(
      (item) =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.slug === 'string' &&
        typeof item.price === 'string' &&
        typeof item.currency === 'string' &&
        Number.isSafeInteger(item.stock) &&
        Array.isArray(item.images) &&
        item.category !== null &&
        typeof item.category === 'object' &&
        typeof item.category.name === 'string',
    ) &&
    Number.isSafeInteger(page.total) &&
    page.total! >= 0 &&
    Number.isSafeInteger(page.page) &&
    page.page! >= 1 &&
    Number.isSafeInteger(page.limit) &&
    page.limit! >= 1 &&
    page.limit! <= 100 &&
    Number.isSafeInteger(page.totalPages) &&
    page.totalPages === Math.ceil(page.total! / page.limit!) &&
    page.data.length <= page.limit! &&
    page.data.length <= page.total!
  );
}

export async function fetchPublicProductsPage(
  filters: PublicProductFilters = {},
  options: {
    baseUrl?: string;
    signal?: AbortSignal;
    headers?: HeadersInit;
    noStore?: boolean;
  } = {},
): Promise<ProductPage> {
  const url = buildPublicProductsUrl(filters, options.baseUrl);
  const signal = options.signal;
  signal?.throwIfAborted();
  let response: Response;
  try {
    response = await fetch(url, {
      ...(options.noStore || filters.search?.trim()
        ? { cache: 'no-store' as const }
        : { next: { revalidate: 60 } }),
      ...(signal && { signal }),
      ...(options.headers && { headers: options.headers }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new PublicProductsApiError(0);
  }
  signal?.throwIfAborted();
  if (!response.ok) {
    throw new PublicProductsApiError(
      response.status,
      response.status === 429
        ? retryAfterMilliseconds(response.headers.get('retry-after'))
        : undefined,
    );
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new PublicProductsApiError(502);
  }
  signal?.throwIfAborted();
  if (!isProductPage(data)) throw new PublicProductsApiError(502);
  return data;
}
