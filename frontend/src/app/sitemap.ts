import type { MetadataRoute } from 'next';
import { routing } from '@/i18n/routing';
import { getCategories, getProductsPage } from '@/lib/serverApi.ts';
import { buildAlternates, type Alternates } from '@/lib/seo/core';
import { getSiteUrl } from '@/lib/seo/metadata';
import type { Product } from '@/types/product';

/** Public indexable pages without parameters. */
const STATIC_PATHS = ['/', '/catalog', '/about', '/contacts'] as const;
const PRODUCTS_PER_REQUEST = 100; // API maximum
const MAX_PRODUCT_PAGES = 200;

async function getAllPublicProducts(): Promise<Product[]> {
  const products: Product[] = [];
  for (let page = 1; page <= MAX_PRODUCT_PAGES; page += 1) {
    const result = await getProductsPage({
      page,
      limit: PRODUCTS_PER_REQUEST,
      locale: routing.defaultLocale,
    });
    products.push(...result.data);
    if (page >= result.totalPages || result.data.length === 0) break;
  }
  return products;
}

function entries(
  siteUrl: string,
  path: string,
  options: {
    query?: URLSearchParams;
    lastModified?: string;
    changeFrequency: 'daily' | 'weekly' | 'monthly';
    priority: number;
  },
): MetadataRoute.Sitemap {
  // one entry per locale, each listing all language versions
  return routing.locales.map((locale) => {
    const alternates: Alternates = buildAlternates(
      siteUrl,
      locale,
      path,
      routing,
      options.query,
    );
    return {
      url: alternates.canonical,
      ...(options.lastModified && { lastModified: options.lastModified }),
      changeFrequency: options.changeFrequency,
      priority: options.priority,
      alternates: { languages: alternates.languages },
    };
  });
}

/**
 * Public pages, categories and active products in every locale, with the same
 * canonical URLs as the pages themselves. Private pages are not listed. If the
 * API fails the request fails too (crawlers retry), instead of serving an
 * incomplete sitemap.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = await getSiteUrl();
  if (!siteUrl) return [];

  const [categories, products] = await Promise.all([
    getCategories(routing.defaultLocale),
    getAllPublicProducts(),
  ]);

  // pages may shift while they are read: keep each product once
  const uniqueProducts = [
    ...new Map(products.map((product) => [product.id, product])).values(),
  ];
  // A category page lists the products of the category and of its direct
  // subcategories; empty categories stay reachable but are not listed.
  const categoriesWithProducts = new Set<string>();
  for (const product of uniqueProducts) {
    categoriesWithProducts.add(product.categoryId);
    if (product.category?.parentId) {
      categoriesWithProducts.add(product.category.parentId);
    }
  }
  return [
    ...STATIC_PATHS.flatMap((path) =>
      entries(siteUrl, path, {
        changeFrequency:
          path === '/' || path === '/catalog' ? 'daily' : 'monthly',
        priority: path === '/' ? 1 : 0.7,
      }),
    ),
    ...categories
      .filter((category) => categoriesWithProducts.has(category.id))
      .flatMap((category) =>
        entries(siteUrl, '/catalog', {
          query: new URLSearchParams({ categorySlug: category.slug }),
          lastModified: category.updatedAt,
          changeFrequency: 'weekly',
          priority: 0.8,
        }),
      ),
    ...uniqueProducts.flatMap((product) =>
      entries(siteUrl, `/catalog/${product.id}`, {
        lastModified: product.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.6,
      }),
    ),
  ];
}
