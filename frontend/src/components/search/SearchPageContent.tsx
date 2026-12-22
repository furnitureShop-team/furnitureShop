'use client';

import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import {
  buildStorefrontSearchHref,
  changeStorefrontSearchQuery,
  readStorefrontSearchQuery,
  toPublicProductFilters,
  type SearchLocale,
} from '@/lib/storefrontSearchQuery';
import { useStorefrontSearch } from '@/lib/useStorefrontSearch';
import { SearchForm } from './SearchForm';
import { SearchResults } from './SearchResults';

export function SearchPageContent({ source }: { source: string }) {
  const t = useTranslations('StorefrontSearch');
  const locale = useLocale() as SearchLocale;
  const router = useRouter();
  const { query, issue } = readStorefrontSearchQuery(source);
  const [draft, setDraft] = useState(query.q);
  const [pending, startTransition] = useTransition();
  const resource = useStorefrontSearch(
    toPublicProductFilters(query, locale),
    issue,
  );
  const limited = resource.rateLimited;
  const navigate = (q: string) => {
    if (q && limited) return;
    const next = changeStorefrontSearchQuery(query, { q, page: 1 });
    if (next.q && next.q === query.q && next.page === query.page) {
      resource.retry();
      return;
    }
    startTransition(() => router.push(buildStorefrontSearchHref(next)));
  };
  return (
    <div className="sf-search-page">
      <nav className="sf-search-breadcrumb" aria-label={t('breadcrumb')}>
        <Link href="/">{t('home')}</Link>
        <span aria-hidden="true"> / </span>
        <span>{t('resultsTitle')}</span>
      </nav>
      <h1>{t('resultsTitle')}</h1>
      <div className="sf-search-page-form">
        <SearchForm
          value={draft}
          onChange={setDraft}
          onSubmit={navigate}
          onClear={() => navigate('')}
          disabled={pending || limited}
        />
      </div>
      {query.q && (
        <div className="sf-search-clear">
          <Link
            href={buildStorefrontSearchHref(
              changeStorefrontSearchQuery(query, { q: '' }),
            )}
            prefetch={false}
          >
            {t('clear')}
          </Link>
        </div>
      )}
      <SearchResults
        state={resource.state}
        query={query}
        onRetry={resource.retry}
      />
      {!query.q && (
        <div className="sf-search-catalog-link">
          <Link href={buildStorefrontSearchHref(query)}>{t('catalog')}</Link>
        </div>
      )}
    </div>
  );
}
