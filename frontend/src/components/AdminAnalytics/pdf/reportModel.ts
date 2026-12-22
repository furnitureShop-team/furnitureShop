import type {
  AnalyticsBreakdownRow,
  AnalyticsBreakdowns,
  AnalyticsLowStock,
  AnalyticsOverview,
  AnalyticsTopProduct,
  AnalyticsTopProducts,
  FinanceEntriesPage,
  FinanceEntry,
} from '@/lib/adminAnalyticsApi';
import {
  formatBucket,
  formatFullDate,
  formatRange,
  percentChange,
} from '@/lib/analyticsPeriod';
import {
  chartTheme,
  customerTypeColors,
  deliveryColors,
  paymentColors,
  seriesPalette,
  statusColors,
} from '../chartTheme';
import { ANALYTICS_KPI_IDS, type AnalyticsKpiId } from '../dashboardCatalog';
import { KPI_DEFINITIONS } from '../kpiDefinitions';

export const REPORT_TYPES = [
  'sales',
  'products',
  'finance',
  'customers',
  'full',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** Which data a report needs besides the overview. */
export const REPORT_NEEDS: Record<
  ReportType,
  { topProducts?: true; lowStock?: true; breakdowns?: true; finance?: true }
> = {
  sales: { breakdowns: true },
  products: { topProducts: true, lowStock: true, breakdowns: true },
  finance: { finance: true },
  customers: { breakdowns: true },
  full: { topProducts: true, lowStock: true, breakdowns: true, finance: true },
};

export type Trend = 'up' | 'down' | 'flat' | 'new';

export type ReportSection =
  | {
      kind: 'kpis';
      title: string;
      headers: [string, string, string, string];
      rows: {
        label: string;
        current: string;
        previous: string;
        change: string;
        trend: Trend;
        /** Growth is good (green) or bad (red) */
        good: boolean;
      }[];
    }
  | {
      kind: 'chart';
      title: string;
      maxLabel: string;
      legend: { label: string; color: string }[];
      groups: { label: string; values: number[] }[];
    }
  | {
      kind: 'table';
      title: string;
      subtitle?: string;
      headers: string[];
      /** Percent of the row width per column */
      widths: number[];
      alignRight: number[];
      rows: { cells: string[]; color?: string }[];
      /** Shown instead of the table when there are no rows */
      empty?: string;
      note?: string;
    };

/** Everything the PDF shows, already translated and formatted. */
export interface ReportModel {
  type: ReportType;
  fileName: string;
  title: string;
  storeName: string;
  periodText: string;
  comparisonText: string;
  generatedText: string;
  pageLabel: string;
  sections: ReportSection[];
}

export interface ReportData {
  overview: AnalyticsOverview;
  topProducts?: AnalyticsTopProducts;
  lowStock?: AnalyticsLowStock;
  breakdowns?: AnalyticsBreakdowns;
  finance?: { entries: FinanceEntry[]; totals: FinanceEntriesPage['totals'] };
}

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;

export interface ReportFormat {
  locale: string;
  money: (value: string | number) => string;
  number: (value: number) => string;
  percent: (value: number) => string;
  share: (value: number) => string;
  duration: (value: number) => string;
}

export interface ReportInput extends ReportData {
  type: ReportType;
  generatedAt: Date;
  /** Translator for the `AdminAnalytics` namespace. */
  t: Translate;
  format: ReportFormat;
}

const REPORT_KPIS: Record<ReportType, readonly AnalyticsKpiId[]> = {
  sales: [
    'revenue',
    'orders',
    'averageOrderValue',
    'deliveredOrders',
    'itemsSold',
    'canceledOrders',
    'cancellationRate',
    'deliveryRate',
  ],
  products: ['itemsSold', 'revenue', 'averageOrderValue', 'deliveredOrders'],
  finance: ['revenue', 'otherIncome', 'totalIncome', 'expenses', 'netProfit'],
  customers: [
    'newCustomers',
    'orders',
    'deliveredOrders',
    'averageOrderValue',
    'supportConversations',
    'supportResponseTime',
  ],
  full: ANALYTICS_KPI_IDS,
};

export function buildReportModel(input: ReportInput): ReportModel {
  const { type, overview, t, format } = input;
  const { period, previousPeriod, series } = overview;
  const { locale } = format;
  const unavailable = t('pdf.unavailable');
  const bucket = (date: string) => formatBucket(date, period.interval, locale);
  const intervalName = t(`pdf.interval.${period.interval}`);
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  const kpis = (): ReportSection => ({
    kind: 'kpis',
    title: t('pdf.summary'),
    headers: [
      t('pdf.metric'),
      t('pdf.current'),
      t('pdf.previous'),
      t('pdf.change'),
    ],
    rows: REPORT_KPIS[type].map((id) => {
      const kpi = KPI_DEFINITIONS[id];
      const current = kpi.value(overview.totals.current);
      const previous = kpi.value(overview.totals.previous);
      const show = (value: number) =>
        kpi.kind === 'money'
          ? format.money(value)
          : kpi.kind === 'percent'
            ? format.share(value)
            : kpi.kind === 'duration'
              ? format.duration(value)
              : format.number(value);
      const change =
        kpi.kind === 'percent'
          ? current - previous
          : percentChange(current, previous);

      let trend: Trend = 'flat';
      let changeText = t('kpi.noChange');
      if (kpi.kind === 'duration' && current <= 0) {
        changeText = '—';
      } else if (change === null) {
        trend = 'new';
        changeText = t('kpi.newValue');
      } else if (Math.abs(change) >= 0.05) {
        trend = change > 0 ? 'up' : 'down';
        changeText =
          kpi.kind === 'percent'
            ? `${change > 0 ? '+' : '−'}${t('kpi.points', {
                value: decimal.format(Math.abs(change)),
              })}`
            : format.percent(change);
      }

      return {
        label: t(`kpi.${id}`),
        current: show(current),
        previous: show(previous),
        change: changeText,
        trend,
        good: kpi.goodWhenUp ? trend === 'up' : trend === 'down',
      };
    }),
  });

  const chart = (
    title: string,
    legend: { label: string; color: string }[],
    values: (point: (typeof series)[number]) => number[],
    valueKind: 'money' | 'number' = 'money',
  ): ReportSection => {
    const groups = series.map((point) => ({
      label: bucket(point.date),
      values: values(point),
    }));
    const max = Math.max(0, ...groups.flatMap((group) => group.values));
    return {
      kind: 'chart',
      title,
      legend,
      groups,
      maxLabel: valueKind === 'money' ? format.money(max) : format.number(max),
    };
  };

  const revenueChart = () =>
    chart(
      t('pdf.revenueChart', { interval: intervalName }),
      [{ label: t('charts.revenue'), color: chartTheme.revenue }],
      (point) => [Number(point.revenue)],
    );

  const financeChart = () =>
    chart(
      t('pdf.financeChart', { interval: intervalName }),
      [
        { label: t('finance.income'), color: chartTheme.income },
        { label: t('finance.expenses'), color: chartTheme.expenses },
      ],
      (point) => [
        Number(point.revenue) + Number(point.otherIncome),
        Number(point.expenses),
      ],
    );

  const customersChart = () =>
    chart(
      t('pdf.customersChart', { interval: intervalName }),
      [{ label: t('charts.newCustomers'), color: chartTheme.customers }],
      (point) => [point.newCustomers],
      'number',
    );

  const totalOrders = overview.ordersByStatus.reduce(
    (sum, entry) => sum + entry.count,
    0,
  );
  const shareOf = (part: number, whole: number) =>
    format.share(whole > 0 ? Math.round((part / whole) * 100) : 0);

  const statusTable = (): ReportSection => ({
    kind: 'table',
    title: t('charts.statusTitle'),
    headers: [t('pdf.status'), t('charts.orders'), t('pdf.share')],
    widths: [56, 22, 22],
    alignRight: [1, 2],
    rows: overview.ordersByStatus.map((entry) => ({
      color: statusColors[entry.status],
      cells: [
        t(`status.${entry.status}`),
        format.number(entry.count),
        shareOf(entry.count, totalOrders),
      ],
    })),
  });

  const salesSeriesTable = (): ReportSection => ({
    kind: 'table',
    title: t('pdf.salesTable'),
    headers: [
      t('pdf.date'),
      t('charts.orders'),
      t('charts.deliveredOrders'),
      t('charts.revenue'),
    ],
    widths: [34, 18, 20, 28],
    alignRight: [1, 2, 3],
    rows: series.map((point) => ({
      cells: [
        bucket(point.date),
        format.number(point.orders),
        format.number(point.deliveredOrders),
        format.money(point.revenue),
      ],
    })),
  });

  const financeSeriesTable = (): ReportSection => ({
    kind: 'table',
    title: t('pdf.financeTable'),
    headers: [
      t('pdf.date'),
      t('finance.income'),
      t('finance.expenses'),
      t('finance.profit'),
    ],
    widths: [28, 24, 24, 24],
    alignRight: [1, 2, 3],
    rows: series.map((point) => {
      const income = Number(point.revenue) + Number(point.otherIncome);
      const expenses = Number(point.expenses);
      return {
        cells: [
          bucket(point.date),
          format.money(income),
          format.money(expenses),
          format.money(income - expenses),
        ],
      };
    }),
  });

  const customersSeriesTable = (): ReportSection => ({
    kind: 'table',
    title: t('pdf.customersTable'),
    headers: [t('pdf.date'), t('charts.newCustomers'), t('charts.orders')],
    widths: [44, 28, 28],
    alignRight: [1, 2],
    rows: series.map((point) => ({
      cells: [
        bucket(point.date),
        format.number(point.newCustomers),
        format.number(point.orders),
      ],
    })),
  });

  const productTable = (
    title: string,
    products: AnalyticsTopProduct[] | undefined,
  ): ReportSection => ({
    kind: 'table',
    title,
    headers: ['#', t('pdf.product'), t('pdf.quantity'), t('charts.revenue')],
    widths: [7, 53, 15, 25],
    alignRight: [0, 2, 3],
    rows: (products ?? []).map((product, index) => ({
      cells: [
        String(index + 1),
        product.name,
        format.number(product.quantity),
        format.money(product.revenue),
      ],
    })),
    empty: products ? t('topProducts.empty') : unavailable,
  });

  const categoryTable = (): ReportSection => {
    const categories = input.breakdowns?.byCategory;
    const total = (categories ?? []).reduce(
      (sum, row) => sum + Number(row.revenue),
      0,
    );
    return {
      kind: 'table',
      title: t('widgets.categoryRevenue'),
      headers: [
        t('pdf.category'),
        t('pdf.quantity'),
        t('charts.revenue'),
        t('pdf.share'),
      ],
      widths: [43, 15, 26, 16],
      alignRight: [1, 2, 3],
      rows: (categories ?? []).map((row, index) => ({
        color: seriesPalette[index % seriesPalette.length],
        cells: [
          row.name ?? t('breakdowns.deletedProducts'),
          format.number(row.quantity),
          format.money(row.revenue),
          shareOf(Number(row.revenue), total),
        ],
      })),
      empty: categories ? t('topProducts.empty') : unavailable,
    };
  };

  const methodTable = <T extends string>(
    labelKey: 'payment' | 'delivery' | 'customerType',
    rows: AnalyticsBreakdownRow<T>[] | undefined,
    colors: Record<T, string>,
  ): ReportSection => {
    const total = (rows ?? []).reduce((sum, row) => sum + row.orders, 0);
    return {
      kind: 'table',
      title: t(`breakdowns.${labelKey}Title`),
      headers: [
        t(`breakdowns.${labelKey}Column`),
        t('charts.orders'),
        t('pdf.share'),
        t('charts.revenue'),
      ],
      widths: [40, 16, 16, 28],
      alignRight: [1, 2, 3],
      rows: (rows ?? []).map((row) => ({
        color: colors[row.key],
        cells: [
          t(`breakdowns.${labelKey}.${row.key}`),
          format.number(row.orders),
          shareOf(row.orders, total),
          format.money(row.revenue),
        ],
      })),
      empty: rows ? undefined : unavailable,
      note: rows ? t('pdf.revenueNote') : undefined,
    };
  };

  const lowStockTable = (): ReportSection => {
    const lowStock = input.lowStock;
    const hidden = lowStock ? lowStock.total - lowStock.items.length : 0;
    return {
      kind: 'table',
      title: t('lowStock.title'),
      subtitle: lowStock
        ? t('lowStock.subtitle', { threshold: lowStock.threshold })
        : undefined,
      headers: [t('pdf.product'), t('pdf.stock')],
      widths: [78, 22],
      alignRight: [1],
      rows: (lowStock?.items ?? []).map((product) => ({
        cells: [product.name, format.number(product.stock)],
      })),
      empty: lowStock ? t('lowStock.empty') : unavailable,
      note: hidden > 0 ? t('lowStock.more', { count: hidden }) : undefined,
    };
  };

  const financeEntriesTable = (): ReportSection => {
    const finance = input.finance;
    return {
      kind: 'table',
      title: t('finance.entriesTitle'),
      subtitle: finance
        ? t('pdf.financeTotals', {
            income: format.money(finance.totals.income),
            expenses: format.money(finance.totals.expenses),
            balance: format.money(finance.totals.balance),
          })
        : undefined,
      headers: [
        t('pdf.date'),
        t('finance.type'),
        t('finance.description'),
        t('finance.amount'),
      ],
      widths: [24, 14, 40, 22],
      alignRight: [3],
      rows: (finance?.entries ?? []).map((entry) => ({
        color:
          entry.type === 'INCOME' ? chartTheme.income : chartTheme.expenses,
        cells: [
          formatFullDate(entry.occurredOn, locale),
          entry.type === 'INCOME'
            ? t('finance.typeIncome')
            : t('finance.typeExpense'),
          entry.description,
          `${entry.type === 'INCOME' ? '+' : '−'}${format.money(entry.amount)}`,
        ],
      })),
      empty: finance ? t('finance.empty') : unavailable,
    };
  };

  const breakdowns = input.breakdowns;
  const sectionsByType: Record<ReportType, () => ReportSection[]> = {
    sales: () => [
      kpis(),
      revenueChart(),
      statusTable(),
      methodTable('payment', breakdowns?.byPaymentMethod, paymentColors),
      methodTable('delivery', breakdowns?.byDeliveryMethod, deliveryColors),
      salesSeriesTable(),
    ],
    products: () => [
      kpis(),
      productTable(t('pdf.topByRevenue'), input.topProducts?.byRevenue),
      productTable(t('pdf.topByQuantity'), input.topProducts?.byQuantity),
      categoryTable(),
      lowStockTable(),
    ],
    finance: () => [
      kpis(),
      financeChart(),
      financeSeriesTable(),
      financeEntriesTable(),
    ],
    customers: () => [
      kpis(),
      customersChart(),
      methodTable(
        'customerType',
        breakdowns?.byCustomerType,
        customerTypeColors,
      ),
      methodTable('payment', breakdowns?.byPaymentMethod, paymentColors),
      customersSeriesTable(),
    ],
    full: () => [
      kpis(),
      revenueChart(),
      financeChart(),
      statusTable(),
      productTable(t('pdf.topByRevenue'), input.topProducts?.byRevenue),
      categoryTable(),
      methodTable('payment', breakdowns?.byPaymentMethod, paymentColors),
      methodTable('delivery', breakdowns?.byDeliveryMethod, deliveryColors),
      methodTable(
        'customerType',
        breakdowns?.byCustomerType,
        customerTypeColors,
      ),
      lowStockTable(),
      financeEntriesTable(),
      salesSeriesTable(),
      financeSeriesTable(),
    ],
  };

  return {
    type,
    fileName: `${type}-report_${period.from}_${period.to}.pdf`,
    title: t(`reports.${type}.title`),
    storeName: t('pdf.storeName'),
    periodText: t('pdf.period', { range: formatRange(period, locale) }),
    comparisonText: t('pdf.comparison', {
      range: formatRange(previousPeriod, locale),
    }),
    generatedText: t('pdf.generatedAt', {
      date: new Intl.DateTimeFormat(locale, {
        dateStyle: 'long',
        timeStyle: 'short',
      }).format(input.generatedAt),
    }),
    // Placeholders are filled per page by the PDF renderer.
    pageLabel: t('pdf.page', { page: '{page}', total: '{total}' }),
    sections: sectionsByType[type](),
  };
}
