'use client';

import { useTranslations } from 'next-intl';
import type { AnalyticsOverview } from '@/lib/adminAnalyticsApi';
import { statusColors } from './chartTheme';
import { DonutBreakdown } from './DonutBreakdown';
import type { AnalyticsFormat } from './useAnalyticsFormat';

export function OrdersStatusChart({
  overview,
  format,
}: {
  overview: AnalyticsOverview;
  format: AnalyticsFormat;
}) {
  const t = useTranslations('AdminAnalytics');
  const total = overview.ordersByStatus.reduce(
    (sum, entry) => sum + entry.count,
    0,
  );

  return (
    <DonutBreakdown
      format={format}
      centerLabel={t('charts.totalOrders')}
      valueLabel={t('charts.orders')}
      ariaLabel={t('charts.statusSummary', { total })}
      items={overview.ordersByStatus.map((entry) => ({
        key: entry.status,
        label: t(`status.${entry.status}`),
        value: entry.count,
        color: statusColors[entry.status],
      }))}
    />
  );
}
