import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { ProductDetails } from '@/components/ProductDetails';
import { getProductById } from '@/lib/serverApi.ts';
import { getProductMainImage } from '@/lib/product';
import { toDescription } from '@/lib/seo/core';
import { apiImageUrl, buildPageMetadata, pageLocale } from '@/lib/seo/metadata';
import type { Product } from '@/types/product';

// Uses the same cached getProductById call as the page: no extra request.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const [locale, { id }] = await Promise.all([pageLocale(params), params]);
  const seo = await getTranslations({ locale, namespace: 'Seo.product' });

  let product: Product | null;
  try {
    product = await getProductById(id, locale);
  } catch (error) {
    console.error('Failed to load product metadata:', error);
    return {
      title: seo('unavailable'),
      robots: { index: false, follow: true },
    };
  }
  if (!product) {
    return { title: seo('notFound'), robots: { index: false, follow: false } };
  }

  const categoryName = product.category?.name?.trim();
  const description =
    toDescription(product.description) ||
    (categoryName
      ? seo('description', { name: product.name, category: categoryName })
      : seo('descriptionWithoutCategory', { name: product.name }));
  const imageUrl = apiImageUrl(getProductMainImage(product, ''));

  // Canonical by id: the product is also reachable by slug, links use the id.
  return buildPageMetadata({
    locale,
    path: `/catalog/${product.id}`,
    title: product.name,
    description,
    image: imageUrl ? { url: imageUrl, alt: product.name } : null,
  });
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { id } = await params;
  const locale = await getLocale();
  const product = await getProductById(id, locale as 'ru' | 'ky' | 'en');

  if (!product) {
    notFound();
  }

  return <ProductDetails key={product.id} product={product} />;
}
