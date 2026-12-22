import 'server-only';

import { cache } from 'react';
import type { Product, ProductPage } from '@/types/product';
import type { Category } from '@/types/category';
import type { Banner } from '@/types/banner';
import { fetchPublicProductsPage } from './publicProductsApi.ts';
import type { PublicProductFilters } from './storefrontSearchQuery.ts';
import {
  getSsrCatalogConfig,
  getSsrCatalogHeaders,
} from './ssrCatalogRequest.ts';

const serverApiUrl = process.env.API_URL_SERVER || 'http://localhost:3001';

async function catalogRequest() {
  // Read at runtime: these private values are not Docker build arguments.
  const config = getSsrCatalogConfig(process.env);
  if (!config) return { baseUrl: serverApiUrl, noStore: false, headers: {} };
  const { headers } = await import('next/headers.js');
  return {
    baseUrl: config.baseUrl,
    noStore: true,
    headers: getSsrCatalogHeaders(await headers(), config),
  };
}

async function catalogFetch(path: string, noStore = false) {
  const request = await catalogRequest();
  return fetch(`${request.baseUrl}${path}`, {
    headers: request.headers,
    ...(request.noStore || noStore
      ? { cache: 'no-store' as const }
      : { next: { revalidate: 60 } }),
  });
}

async function fetchApi<T>(path: string, noStore = false): Promise<T> {
  try {
    const response = await catalogFetch(path, noStore);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status} at ${path}`);
    }

    return (await response.json()) as T;
  } catch (error) {
    console.error(`[API Error] Failed to fetch: ${path}`, error);
    throw error;
  }
}

export const getProductsPage = cache(
  async (filters?: PublicProductFilters): Promise<ProductPage> =>
    fetchPublicProductsPage(filters, await catalogRequest()),
);

export const getProducts = cache(
  async (filters?: PublicProductFilters): Promise<Product[]> => {
    const response = await getProductsPage(filters);
    return response.data;
  },
);

export const getCategories = cache(
  async (locale: 'ru' | 'ky' | 'en' = 'ru'): Promise<Category[]> => {
    const data = await fetchApi<Category[]>(`/categories?locale=${locale}`);
    return Array.isArray(data) ? data : [];
  },
);

export const getActiveBanners = cache(async (): Promise<Banner[]> => {
  const data = await fetchApi<Banner[]>('/banners', true);
  return Array.isArray(data) ? data : [];
});

export const getProductById = cache(
  async (
    id: string,
    locale: 'ru' | 'ky' | 'en' = 'ru',
  ): Promise<Product | null> => {
    const response = await catalogFetch(
      `/products/${encodeURIComponent(id)}?locale=${locale}`,
    );
    if (response.status === 404) return null;

    if (!response.ok) {
      throw new Error(
        `Failed to fetch product with id ${id}: HTTP ${response.status}`,
      );
    }

    return response.json();
  },
);
