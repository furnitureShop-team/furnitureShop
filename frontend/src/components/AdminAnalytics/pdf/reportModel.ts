import type {
  AnalyticsLowStock,
  AnalyticsOverview,
  AnalyticsTopProducts,
} from '@/lib/adminAnalyticsApi';
import {
  formatBucket,
  formatRange,
  percentChange,
} from '@/lib/analyticsPeriod';
import { chartTheme, statusColors } from '../chartTheme';
import { KPI_DEFINITIONS } from '../kpiDefinitions';

/** Everything the PDF shows, already translated and formatted. */
export interface ReportModel {
  fileName: string;
  title: string;
  storeName: string;
  periodText: string;
  comparisonText: string;
  generatedText: string;
  pageLabel: string;
  kpis: {
    title: string;
    headers: [string, string, string, string];
    rows: {
      label: string;
      current: string;
      previous: string;
      change: string;
      trend: 'up' | 'down' | 'flat' | 'new';
    }[];
  };
  revenueChart: {
    title: string;
    color: string;
    maxLabel: string;
    bars: { label: string; value: number }[];
  };
  series: {
    title: string;
    headers: [string, string, string, string, string];
    rows: [string, string, string, string, string][];
  };
  statuses: {
    title: string;
    headers: [string, string, string];
    rows: { label: string; count: string; share: string; color: string }[];
  };
  topProducts: {
    title: string;
    unavailable?: string;
    empty?: string;
    headers: [string, string, string, string];
    rows: [string, string, string, string][];
  };
  lowStock: {
    title: string;
    subtitle?: string;
    unavailable?: string;
    empty?: string;
    headers: [string, string];
    rows: [string, string][];
    more?: string;
  };
}

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

interface ReportFormat {
  locale: string;
  money: (value: string | number) => string;
  number: (value: number) => string;
  percent: (value: number) => string;
}

export interface ReportInput {
  overview: AnalyticsOverview;
  topProducts?: AnalyticsTopProducts;
  lowStock?: AnalyticsLowStock;
  generatedAt: Date;
  /** Translator for the `AdminAnalytics` namespace. */
  t: Translate;
  format: ReportFormat;
}

export function buildReportModel({
  overview,
  topProducts,
  lowStock,
  generatedAt,
  t,
  format,
}: ReportInput): ReportModel {
  const { period, previousPeriod, totals, series } = overview;
  const { locale } = format;
  const totalOrders = overview.ordersByStatus.reduce(
    (sum, entry) => sum + entry.count,
    0,
  );
  const maxRevenue = Math.max(
    0,
    ...series.map((point) => Number(point.revenue)),
  );

  const kpiRows = KPI_DEFINITIONS.map((kpi) => {
    const current = Number(totals.current[kpi.key]);
    const previous = Number(totals.previous[kpi.key]);
    const show = (value: number) =>
      kpi.kind === 'money' ? format.money(value) : format.number(value);
    const change = percentChange(current, previous);

    let trend: ReportModel['kpis']['rows'][number]['trend'] = 'flat';
    let changeText = t('kpi.noChange');
    if (change === null) {
      trend = 'new';
      changeText = t('kpi.newValue');
    } else if (Math.abs(change) >= 0.05) {
      trend = change > 0 ? 'up' : 'down';
      changeText = format.percent(change);
    }

    return {
      label: t(`kpi.${kpi.key}`),
      current: show(current),
      previous: show(previous),
      change: changeText,
      trend,
    };
  });

  const topRows = (topProducts?.byRevenue ?? []).map(
    (product, index): [string, string, string, string] => [
      String(index + 1),
      product.name,
      format.number(product.quantity),
      format.money(product.revenue),
    ],
  );

  const hiddenLowStock = lowStock ? lowStock.total - lowStock.items.length : 0;

  return {
    fileName: `analytics-report_${period.from}_${period.to}.pdf`,
    title: t('pdf.title'),
    storeName: t('pdf.storeName'),
    periodText: t('pdf.period', { range: formatRange(period, locale) }),
    comparisonText: t('pdf.comparison', {
      range: formatRange(previousPeriod, locale),
    }),
    generatedText: t('pdf.generatedAt', {
      date: new Intl.DateTimeFormat(locale, {
        dateStyle: 'long',
        timeStyle: 'short',
      }).format(generatedAt),
    }),
    // Placeholders are filled per page by the PDF renderer.
    pageLabel: t('pdf.page', { page: '{page}', total: '{total}' }),
    kpis: {
      title: t('pdf.summary'),
      headers: [
        t('pdf.metric'),
        t('pdf.current'),
        t('pdf.previous'),
        t('pdf.change'),
      ],
      rows: kpiRows,
    },
    revenueChart: {
      title: t('pdf.revenueChart', {
        interval: t(`pdf.interval.${period.interval}`),
      }),
      color: chartTheme.revenue,
      maxLabel: format.money(maxRevenue),
      bars: series.map((point) => ({
        label: formatBucket(point.date, period.interval, locale),
        value: Number(point.revenue),
      })),
    },
    series: {
      title: t('pdf.seriesTable'),
      headers: [
        t('pdf.date'),
        t('charts.orders'),
        t('charts.deliveredOrders'),
        t('charts.newCustomers'),
        t('charts.revenue'),
      ],
      rows: series.map((point) => [
        formatBucket(point.date, period.interval, locale),
        format.number(point.orders),
        format.number(point.deliveredOrders),
        format.number(point.newCustomers),
        format.money(point.revenue),
      ]),
    },
    statuses: {
      title: t('charts.statusTitle'),
      headers: [t('pdf.status'), t('charts.orders'), t('pdf.share')],
      rows: overview.ordersByStatus.map((entry) => ({
        label: t(`status.${entry.status}`),
        count: format.number(entry.count),
        share: `${totalOrders > 0 ? Math.round((entry.count / totalOrders) * 100) : 0}%`,
        color: statusColors[entry.status],
      })),
    },
    topProducts: {
      title: t('topProducts.title'),
      unavailable: topProducts ? undefined : t('pdf.unavailable'),
      empty:
        topProducts && topRows.length === 0
          ? t('topProducts.empty')
          : undefined,
      headers: ['#', t('pdf.product'), t('pdf.quantity'), t('charts.revenue')],
      rows: topRows,
    },
    lowStock: {
      title: t('lowStock.title'),
      subtitle: lowStock
        ? t('lowStock.subtitle', { threshold: lowStock.threshold })
        : undefined,
      unavailable: lowStock ? undefined : t('pdf.unavailable'),
      empty:
        lowStock && lowStock.items.length === 0
          ? t('lowStock.empty')
          : undefined,
      headers: [t('pdf.product'), t('pdf.stock')],
      rows: (lowStock?.items ?? []).map((product): [string, string] => [
        product.name,
        format.number(product.stock),
      ]),
      more:
        hiddenLowStock > 0
          ? t('lowStock.more', { count: hiddenLowStock })
          : undefined,
    },
  };
}
