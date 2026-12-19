'use client';

import { useTranslations } from 'next-intl';
import type {
  AnalyticsBreakdownRow,
  AnalyticsBreakdowns,
} from '@/lib/adminAnalyticsApi';
import { seriesPalette } from './chartTheme';
import { DonutBreakdown } from './DonutBreakdown';
import type { AnalyticsFormat } from './useAnalyticsFormat';

/** Orders split by payment method, delivery method or customer type. */
export function MethodBreakdown<T extends string>({
  rows,
  colors,
  labelKey,
  format,
}: {
  rows: AnalyticsBreakdownRow<T>[];
  colors: Record<T, string>;
  /** Message namespace under AdminAnalytics.breakdowns, e.g. "payment" */
  labelKey: 'payment' | 'delivery' | 'customerType';
  format: AnalyticsFormat;
}) {
  const t = useTranslations('AdminAnalytics');
  const total = rows.reduce((sum, row) => sum + row.orders, 0);

  return (
    <DonutBreakdown
      format={format}
      centerLabel={t('charts.totalOrders')}
      valueLabel={t('charts.orders')}
      ariaLabel={t('breakdowns.summary', {
        title: t(`breakdowns.${labelKey}Title`),
        total,
      })}
      items={rows.map((row) => ({
        key: row.key,
        label: t(`breakdowns.${labelKey}.${String(row.key)}` as const),
        value: row.orders,
        color: colors[row.key],
        detail: t('breakdowns.revenueDetail', {
          value: format.money(row.revenue),
        }),
      }))}
    />
  );
}

export function hasBreakdownOrders(rows: { orders: number }[]) {
  return rows.some((row) => row.orders > 0);
}

/** Delivered revenue by product category. */
export function CategoryRevenueList({
  categories,
  format,
}: {
  categories: AnalyticsBreakdowns['byCategory'];
  format: AnalyticsFormat;
}) {
  const t = useTranslations('AdminAnalytics');
  const total = categories.reduce((sum, row) => sum + Number(row.revenue), 0);
  const max = Math.max(...categories.map((row) => Number(row.revenue)), 1);

  return (
    <ul className="space-y-3.5">
      {categories.map((row, index) => {
        const revenue = Number(row.revenue);
        const color = seriesPalette[index % seriesPalette.length];

        return (
          <li key={row.categoryId ?? 'deleted'} className="min-w-0">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium text-gray-900">
                {row.name ?? t('breakdowns.deletedProducts')}
              </span>
              <span className="shrink-0 text-gray-500 tabular-nums">
                <span className="font-semibold text-gray-900">
                  {format.money(revenue)}
                </span>
                {' · '}
                {format.share(
                  total > 0 ? Math.round((revenue / total) * 100) : 0,
                )}
              </span>
            </div>
            <div
              aria-hidden="true"
              className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100"
            >
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${Math.max((revenue / max) * 100, 2)}%`,
                  backgroundColor: color,
                }}
              />
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {t('topProducts.quantity', { count: row.quantity })}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
