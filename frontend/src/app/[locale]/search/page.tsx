import type { Metadata } from 'next';
import { getLocale } from 'next-intl/server';
import { SearchPageContent } from '@/components/search/SearchPageContent';

export const metadata: Metadata = { robots: { index: false, follow: true } };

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
