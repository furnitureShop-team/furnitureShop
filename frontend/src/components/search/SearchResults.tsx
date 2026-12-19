'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { usePriceFormatter } from '@/lib/format';
import { getProductMainImage } from '@/lib/product';
import type { StorefrontSearchState } from '@/lib/useStorefrontSearch';
import {
  buildStorefrontSearchHref,
  type StorefrontSearchQuery,
} from '@/lib/storefrontSearchQuery';
import { ProductCard } from '@/components/ProductCard';
import { SearchHighlight } from '@/components/SearchHighlight';

function RetryButton({
  retryAt,
  onRetry,
}: {
  retryAt: number;
  onRetry: () => void;
}) {
  const t = useTranslations('StorefrontSearch');
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (retryAt <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [retryAt]);
  const seconds = Math.max(0, Math.ceil((retryAt - now) / 1000));
  return (
    <button
      type="button"
      className="sf-search-button"
      onClick={onRetry}
      disabled={seconds > 0}
    >
      {seconds > 0 ? t('wait', { seconds }) : t('retry')}
    </button>
  );
}

interface Props {
  state: StorefrontSearchState;
  query: StorefrontSearchQuery;
  onRetry: () => void;
  preview?: boolean;
  onNavigate?: (href: string) => void;
}

export function SearchResults({
  state,
  query,
  onRetry,
  preview = false,
  onNavigate,
}: Props) {
  const t = useTranslations('StorefrontSearch');
  const formatPrice = usePriceFormatter();
  if (state.status !== 'success') {
    const message =
      state.status === 'error'
        ? t(state.error.kind)
        : state.status === 'invalid'
          ? t(state.issue)
          : state.status === 'loading'
            ? t('loading')
            : t('initial');
    return (
      <div
        className="sf-search-feedback"
        data-search-state={state.status}
        role={
          state.status === 'error' || state.status === 'invalid'
            ? 'alert'
            : 'status'
        }
      >
        {state.status === 'loading' && (
          <span className="sf-search-spinner" aria-hidden="true" />
        )}
        <p>{message}</p>
        {state.status === 'error' && (
          <RetryButton retryAt={state.retryAt} onRetry={onRetry} />
        )}
      </div>
    );
  }
  const { data } = state;
  if (data.total === 0)
    return (
      <div
        className="sf-search-feedback"
        data-search-state="empty"
        role="status"
      >
        <strong>{t('emptyTitle')}</strong>
        <p>{t('emptyDescription')}</p>
      </div>
    );
  if (data.data.length === 0)
    return (
      <div className="sf-search-feedback" role="status">
        <p>{t('outOfRange')}</p>
        <Link
          href={buildStorefrontSearchHref({ ...query, page: 1 })}
          prefetch={false}
          className="sf-search-button"
        >
          {t('firstPage')}
        </Link>
      </div>
    );
  const href = (page: number) => buildStorefrontSearchHref({ ...query, page });
  const first = Math.max(1, data.page - 2);
  const last = Math.min(data.totalPages, data.page + 2);
  return (
    <div data-search-state="success">
      <div className="sf-search-summary" aria-live="polite">
        <p>{preview ? t('matches') : t('query', { query: query.q })}</p>
        <p>{t('found', { count: data.total })}</p>
      </div>
      {preview ? (
        <ul className="sf-search-preview-list">
          {data.data.map((product) => (
            <li key={product.id}>
              <Link
                href={`/catalog/${product.id}`}
                prefetch={false}
                className="sf-search-preview-row"
                onClick={(event) => {
                  if (
                    onNavigate &&
                    !event.metaKey &&
                    !event.ctrlKey &&
                    !event.shiftKey &&
                    !event.altKey &&
                    event.button === 0
                  ) {
                    event.preventDefault();
                    onNavigate(`/catalog/${product.id}`);
                  }
                }}
              >
                <Image
                  src={getProductMainImage(product)}
                  alt=""
                  width={56}
                  height={56}
                  unoptimized
                  className="sf-search-thumb"
                />
                <span className="sf-search-preview-copy">
                  <strong>
                    <SearchHighlight text={product.name} query={query.q} />
                  </strong>
                  <span className="sf-search-muted">
                    {product.category.name}
                  </span>
                  <strong>
                    {formatPrice(Number(product.price), product.currency)}
                  </strong>
                </span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {data.data.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                searchQuery={query.q}
              />
            ))}
          </div>
          {data.totalPages > 1 && (
            <nav className="sf-search-pagination" aria-label={t('pagination')}>
              {data.page > 1 && (
                <Link href={href(data.page - 1)} prefetch={false}>
                  {t('previous')}
                </Link>
              )}
              {Array.from(
                { length: last - first + 1 },
                (_, index) => first + index,
              ).map((page) =>
                page === data.page ? (
                  <span key={page} aria-current="page">
                    {page}
                  </span>
                ) : (
                  <Link
                    key={page}
                    href={href(page)}
                    prefetch={false}
                    aria-label={t('page', { page })}
                  >
                    {page}
                  </Link>
                ),
              )}
              {data.page < data.totalPages && (
                <Link href={href(data.page + 1)} prefetch={false}>
                  {t('next')}
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}
