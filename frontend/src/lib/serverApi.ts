import 'server-only';
import { cache } from 'react';
import type { Product, ProductPage } from '@/types/product';
import type { Category } from '@/types/category';
import type { Banner } from '@/types/banner';
import type { AboutContent, AboutLocale } from '@/types/about';

const serverApiUrl = process.env.API_URL_SERVER || 'http://localhost:3001';

async function fetchApi<T>(
  url: string,
  options: RequestInit = { next: { revalidate: 60 } },
): Promise<T> {
  try {
    const response = await fetch(url, options);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status} at ${url}`);
    }

    return (await response.json()) as T;
  } catch (error) {
    console.error(`[API Error] Failed to fetch: ${url}`, error);
    throw error;
  }
}

type ProductFilters = {
  sale?: boolean;
  new?: boolean;
  hit?: boolean;
  categoryId?: string;
  categorySlug?: string;
  page?: number;
  limit?: number;
  locale?: 'ru' | 'ky' | 'en';
};

export const getProductsPage = cache(
  async (filters?: ProductFilters): Promise<ProductPage> => {
    const params = new URLSearchParams();

    if (filters?.locale) params.set('locale', filters.locale);

    if (filters?.sale !== undefined) {
      params.set('sale', String(filters.sale));
    }
    if (filters?.new !== undefined) {
      params.set('new', String(filters.new));
    }
    if (filters?.hit !== undefined) {
      params.set('hit', String(filters.hit));
    }

    if (filters?.categoryId) {
      params.set('categoryId', filters.categoryId);
    }
    if (filters?.categorySlug) {
      params.set('categorySlug', filters.categorySlug);
    }

    if (filters?.page !== undefined) {
      params.set('page', String(filters.page));
    }
    if (filters?.limit !== undefined) {
      params.set('limit', String(filters.limit));
    }

    const queryString = params.toString();
    const url = `${serverApiUrl}/products${queryString ? `?${queryString}` : ''}`;
    const response = await fetchApi<ProductPage>(url);

    if (!response || !Array.isArray(response.data)) {
      throw new Error('GET /products returned an invalid paginated response');
    }

    return response;
  },
);

export const getProducts = cache(
  async (filters?: ProductFilters): Promise<Product[]> => {
    const response = await getProductsPage(filters);
    return response.data;
  },
);

export const getCategories = cache(
  async (locale: 'ru' | 'ky' | 'en' = 'ru'): Promise<Category[]> => {
    const data = await fetchApi<Category[]>(
      `${serverApiUrl}/categories?locale=${locale}`,
    );
    return Array.isArray(data) ? data : [];
  },
);

export const getActiveBanners = cache(async (): Promise<Banner[]> => {
  const data = await fetchApi<Banner[]>(`${serverApiUrl}/banners`, {
    cache: 'no-store',
  });
  return Array.isArray(data) ? data : [];
});

export const getProductById = cache(
  async (
    id: string,
    locale: 'ru' | 'ky' | 'en' = 'ru',
  ): Promise<Product | null> => {
    const url = `${serverApiUrl}/products/${encodeURIComponent(id)}?locale=${locale}`;

    const response = await fetch(url, { next: { revalidate: 60 } });
    if (response.status === 404) return null;

    if (!response.ok) {
      throw new Error(
        `Failed to fetch product with id ${id}: HTTP ${response.status}`,
      );
    }

    return response.json();
  },
);

export const getAboutContent = async (
  locale: AboutLocale,
): Promise<AboutContent> => {
  const params = new URLSearchParams({ locale });
  const url = `${serverApiUrl}/about?${params.toString()}`;

  const response = await fetch(url, {
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch About page: HTTP ${response.status}`);
  }

  const data = (await response.json()) as AboutContent;

  if (
    typeof data.title !== 'string' ||
    typeof data.description !== 'string' ||
    !Array.isArray(data.highlights)
  ) {
    throw new Error('GET /about returned an invalid response');
  }

  return data;
};
