'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { AnalyticsTopProduct } from '@/lib/adminAnalyticsApi';
import { chartTheme } from './chartTheme';
import { SegmentedControl } from './SegmentedControl';
import type { AnalyticsFormat } from './useAnalyticsFormat';

export type TopProductsSort = 'revenue' | 'quantity';

export function TopProductsSortControl({
  value,
  onChange,
}: {
  value: TopProductsSort;
  onChange: (value: TopProductsSort) => void;
}) {
  const t = useTranslations('AdminAnalytics.topProducts');

  return (
    <SegmentedControl
      label={t('sortLabel')}
      value={value}
      onChange={onChange}
      options={[
        { value: 'revenue', label: t('byRevenue') },
        { value: 'quantity', label: t('byQuantity') },
      ]}
    />
  );
}

interface TopProductsListProps {
  products: AnalyticsTopProduct[];
  sort: TopProductsSort;
  format: AnalyticsFormat;
}

export function TopProductsList({
  products,
  sort,
  format,
}: TopProductsListProps) {
  const t = useTranslations('AdminAnalytics.topProducts');
  const metricOf = (product: AnalyticsTopProduct) =>
    sort === 'revenue' ? Number(product.revenue) : product.quantity;
  const max = Math.max(...products.map(metricOf), 1);

  return (
    <ol className="space-y-4">
      {products.map((product, index) => {
        const share = (metricOf(product) / max) * 100;
        const name = product.productId ? (
          <Link
            href={`/admin/products/${product.productId}`}
            className="truncate font-medium text-gray-900 hover:underline"
          >
            {product.name}
          </Link>
        ) : (
          <span className="truncate font-medium text-gray-900">
            {product.name}
          </span>
        );

        return (
          <li key={`${product.productId ?? product.slug}`} className="min-w-0">
            <div className="flex items-baseline gap-3">
              <span className="w-5 shrink-0 text-sm font-semibold text-gray-400 tabular-nums">
                {index + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                {name}
                <span className="shrink-0 text-sm text-gray-500 tabular-nums">
                  {sort === 'revenue' ? (
                    <>
                      <span className="font-semibold text-gray-900">
                        {format.money(product.revenue)}
                      </span>
                      {' · '}
                      {t('quantity', { count: product.quantity })}
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-gray-900">
                        {t('quantity', { count: product.quantity })}
                      </span>
                      {' · '}
                      {format.money(product.revenue)}
                    </>
                  )}
                </span>
              </div>
            </div>
            <div
              aria-hidden="true"
              className="mt-2 ml-8 h-1.5 overflow-hidden rounded-full bg-gray-100"
            >
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${Math.max(share, 2)}%`,
                  backgroundColor:
                    sort === 'revenue' ? chartTheme.revenue : chartTheme.orders,
                }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
