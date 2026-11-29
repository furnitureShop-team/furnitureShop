import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { ProductDetails } from '@/components/ProductDetails';
import { getProductById } from '@/lib/serverApi.ts';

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
