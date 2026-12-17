import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ProductCard } from '@/components/ProductCard';
import { getCategories, getProductsPage } from '@/lib/serverApi.ts';
import type { ProductPage } from '@/types/product';
import type { Category } from '@/types/category';
import { canonicalCatalogQuery, readCatalogQuery } from '@/lib/seo/core';
import { apiImageUrl, buildPageMetadata, pageLocale } from '@/lib/seo/metadata';
import { redirect } from 'next/navigation';
import {
  buildStorefrontSearchHref,
  readStorefrontSearchQuery,
} from '@/lib/storefrontSearchQuery';

interface CatalogPageProps {
  searchParams: Promise<{
    categorySlug?: string;
    category?: string;
    categoryId?: string;
    sale?: string;
    new?: string;
    hit?: string;
    page?: string;
    search?: string | string[];
    limit?: string;
  }>;
}

// The catalog is also the category page (?categorySlug=...). Metadata follows
// the same filters as the page; the canonical URL keeps only categorySlug,
// sale, new, hit and page > 1, so aliases and tracking parameters collapse.
export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const [locale, query] = await Promise.all([
    pageLocale(params),
    searchParams.then(readCatalogQuery),
  ]);
  const [t, seo] = await Promise.all([
    getTranslations({ locale, namespace: 'Catalog' }),
    getTranslations({ locale, namespace: 'Seo.catalog' }),
  ]);

  let category: Category | undefined;
  const wantsCategory = Boolean(query.categorySlug || query.categoryId);
  if (wantsCategory) {
    try {
      const categories = await getCategories(locale);
      category = categories.find((item) =>
        query.categorySlug
          ? item.slug === query.categorySlug
          : item.id === query.categoryId,
      );
    } catch (error) {
      console.error('Failed to load categories for catalog metadata:', error);
    }
  }

  const filterTitle = query.sale
    ? t('saleTitle')
    : query.new
      ? t('newTitle')
      : query.hit
        ? seo('hitTitle')
        : undefined;
  const filterDescription = query.sale
    ? seo('saleDescription')
    : query.new
      ? seo('newDescription')
      : query.hit
        ? seo('hitDescription')
        : seo('description');

  let title: string;
  let description: string;
  if (category) {
    title = filterTitle ? `${filterTitle}: ${category.name}` : category.name;
    description = seo('categoryDescription', { category: category.name });
  } else if (wantsCategory) {
    title = seo('unknownCategory');
    description = seo('description');
  } else {
    title = filterTitle ?? t('title');
    description = filterDescription;
  }
  if (query.page > 1) {
    const suffix = seo('pageSuffix', { page: query.page });
    title = `${title} — ${suffix}`;
    description = `${description} ${suffix}.`;
  }

  const imageUrl = apiImageUrl(category?.image);
  return buildPageMetadata({
    locale,
    path: '/catalog',
    query: canonicalCatalogQuery(query, category?.slug),
    title,
    description,
    image: imageUrl && category ? { url: imageUrl, alt: category.name } : null,
    // an unknown category renders an empty list: keep it out of the index
    noindex: wantsCategory && !category,
  });
}

export default async function CatalogPage({ searchParams }: CatalogPageProps) {
  const params = await searchParams;
  const [t, locale] = await Promise.all([
    getTranslations('Catalog'),
    getLocale(),
  ]);

  // Keep old /catalog?search= links working with the dedicated search page.
  if (params.search !== undefined) {
    const source = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      for (const item of Array.isArray(value)
        ? value
        : value === undefined
          ? []
          : [value])
        source.append(key === 'search' ? 'q' : key, item);
    }
    const { query } = readStorefrontSearchQuery(source);
    const target = query.q
      ? `/search?${source.toString()}`
      : buildStorefrontSearchHref(query);
    redirect(`/${locale}${target}`);
  }

  const activeCategorySlug = params.categorySlug || params.category;
  const categoryId = params.categoryId;

  const isSale = params.sale === 'true' || params.sale === '1';
  const isNewParam = params.new === 'true' || params.new === '1';
  const isHit = params.hit === 'true' || params.hit === '1';

  const parsedPage = Number(params.page ?? '1');
  const requestedPage =
    Number.isSafeInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  let productPage: ProductPage | null = null;
  let hasError = false;

  try {
    productPage = await getProductsPage({
      categoryId,
      categorySlug: activeCategorySlug,
      sale: params.sale !== undefined ? isSale : undefined,
      new: params.new !== undefined ? isNewParam : undefined,
      hit: params.hit !== undefined ? isHit : undefined,
      page: requestedPage,
      locale: locale as 'ru' | 'ky' | 'en',
    });
  } catch (error) {
    console.error('Failed to load catalog products:', error);
    hasError = true;
  }

  const products = productPage?.data ?? [];
  const hasCategory = Boolean(categoryId || activeCategorySlug);

  const title = isSale
    ? t('saleTitle')
    : isNewParam
      ? t('newTitle')
      : hasCategory
        ? t('categoryTitle')
        : t('title');

  const emptyText = isSale
    ? t('emptySale')
    : isNewParam
      ? t('emptyCatalog')
      : hasCategory
        ? t('emptyCategory')
        : t('emptyCatalog');

  const hasActiveFilters = Boolean(
    activeCategorySlug || categoryId || isSale || isNewParam || isHit,
  );

  const buildPageHref = (targetPage: number) => {
    const query = new URLSearchParams();

    if (categoryId) query.set('categoryId', categoryId);
    if (activeCategorySlug) query.set('categorySlug', activeCategorySlug);
    if (params.sale !== undefined) query.set('sale', params.sale);
    if (params.new !== undefined) query.set('new', params.new);
    if (params.hit !== undefined) query.set('hit', params.hit);

    query.set('page', String(targetPage));

    return `/catalog?${query.toString()}`;
  };

  const totalPages = productPage?.totalPages ?? 0;
  const currentPage = productPage?.page ?? requestedPage;
  const firstVisiblePage = Math.max(1, currentPage - 2);
  const lastVisiblePage = Math.min(totalPages, currentPage + 2);

  const visiblePages =
    firstVisiblePage <= lastVisiblePage
      ? Array.from(
          { length: lastVisiblePage - firstVisiblePage + 1 },
          (_, index) => firstVisiblePage + index,
        )
      : [];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-charcoal sm:text-4xl">
          {title}
        </h1>

        {hasActiveFilters && (
          <Link
            href="/catalog"
            className="mt-3 inline-block text-sm text-gray-500 underline hover:text-charcoal"
          >
            {t('showAll')}
          </Link>
        )}
      </div>

      {hasError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-center text-red-700">
          <p className="font-medium">{t('loadErrorTitle')}</p>
          <p className="mt-1 text-sm text-red-600">
            {t('loadErrorDescription')}
          </p>
        </div>
      ) : products.length === 0 ? (
        <p className="text-gray-500">{emptyText}</p>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}

      {!hasError && totalPages > 1 && (
        <nav
          aria-label={t('pagination')}
          className="mt-10 flex flex-wrap items-center justify-center gap-2"
        >
          {currentPage > 1 && (
            <Link
              href={buildPageHref(currentPage - 1)}
              className="storefront-pagination-link rounded-lg border px-3 py-2"
            >
              {t('previousPage')}
            </Link>
          )}

          {visiblePages.map((pageNumber) =>
            pageNumber === currentPage ? (
              <span
                key={pageNumber}
                aria-current="page"
                className="rounded-lg bg-charcoal px-3 py-2 text-white"
              >
                {pageNumber}
              </span>
            ) : (
              <Link
                key={pageNumber}
                href={buildPageHref(pageNumber)}
                className="storefront-pagination-link rounded-lg border px-3 py-2"
              >
                {pageNumber}
              </Link>
            ),
          )}

          {currentPage < totalPages && (
            <Link
              href={buildPageHref(currentPage + 1)}
              className="storefront-pagination-link rounded-lg border px-3 py-2"
            >
              {t('nextPage')}
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
