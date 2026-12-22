import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { SearchPageContent } from '@/components/search/SearchPageContent';
import { pageLocale } from '@/lib/seo/metadata';

// Search results are not indexed, but their links are followed.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await pageLocale(params);
  const seo = await getTranslations({ locale, namespace: 'Seo.search' });
  return { title: seo('title'), robots: { index: false, follow: true } };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [params, locale] = await Promise.all([searchParams, getLocale()]);
  const source = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value)
      ? value
      : value === undefined
        ? []
        : [value])
      source.append(key, item);
  }
  return (
    <SearchPageContent
      key={`${locale}:${source.toString()}`}
      source={source.toString()}
    />
  );
}
