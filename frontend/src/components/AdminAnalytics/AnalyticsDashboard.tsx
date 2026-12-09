'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { CustomSelect } from '@/components/CustomSelect';
import {
  getAllFinanceEntries,
  getAnalyticsBreakdowns,
  getAnalyticsLowStock,
  getAnalyticsOverview,
  getAnalyticsTopProducts,
} from '@/lib/adminAnalyticsApi';
import {
  formatRange,
  resolvePreset,
  todayInStore,
  type DateRange,
} from '@/lib/analyticsPeriod';
import {
  CategoryRevenueList,
  MethodBreakdown,
  hasBreakdownOrders,
} from './BreakdownWidgets';
import {
  customerTypeColors,
  deliveryColors,
  paymentColors,
} from './chartTheme';
import { DashboardCustomizer } from './DashboardCustomizer';
import {
  BREAKDOWN_WIDGETS,
  WIDE_WIDGETS,
  type AnalyticsWidgetId,
} from './dashboardCatalog';
import { ExportPdfButton } from './ExportPdfButton';
import { FinanceChart } from './FinanceChart';
import { FinanceEntriesPanel } from './FinanceEntriesPanel';
import { KpiGrid } from './KpiGrid';
import { LowStockList } from './LowStockList';
import { secondaryButtonClass } from './Modal';
import { OrdersStatusChart } from './OrdersStatusChart';
import {
  PeriodFilter,
  type IntervalChoice,
  type PeriodChoice,
} from './PeriodFilter';
import {
  REPORT_NEEDS,
  type ReportData,
  type ReportType,
} from './pdf/reportModel';
import { SalesChart, SalesChartControls, type SalesMetric } from './SalesChart';
import {
  TopProductsList,
  TopProductsSortControl,
  type TopProductsSort,
} from './TopProductsList';
import { useAnalyticsFormat } from './useAnalyticsFormat';
import { useAnalyticsSection } from './useAnalyticsSection';
import { useDashboardLayout } from './useDashboardLayout';
import { SkeletonBlock, WidgetCard } from './WidgetCard';

const DEFAULT_PRESET = 'last30';
const LOW_STOCK_THRESHOLDS = [0, 3, 5, 10, 20];

function KpiSkeleton({ count }: { count: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
      {Array.from({ length: Math.max(count, 2) }, (_, index) => (
        <SkeletonBlock key={index} className="h-28 sm:h-36" />
      ))}
    </div>
  );
}

function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }, (_, index) => (
        <SkeletonBlock key={index} className="h-8" />
      ))}
    </div>
  );
}

export default function AnalyticsDashboard() {
  const t = useTranslations('AdminAnalytics');
  const format = useAnalyticsFormat();
  const { locale } = format;
  const {
    layout,
    isLoaded: isLayoutLoaded,
    save: saveLayout,
  } = useDashboardLayout();

  const [today] = useState(() => todayInStore());
  const [choice, setChoice] = useState<PeriodChoice>(DEFAULT_PRESET);
  const [range, setRange] = useState<DateRange>(() =>
    resolvePreset(DEFAULT_PRESET, todayInStore()),
  );
  const [interval, setIntervalChoice] = useState<IntervalChoice>('auto');
  const [metric, setMetric] = useState<SalesMetric>('revenue');
  const [topSort, setTopSort] = useState<TopProductsSort>('revenue');
  const [threshold, setThreshold] = useState(5);
  const [isCustomizing, setIsCustomizing] = useState(false);

  // Widget sections wait for the profile layout, so hidden widgets are
  // never requested with the default layout first.
  const shows = (id: AnalyticsWidgetId) =>
    isLayoutLoaded && layout.widgets.includes(id);
  const needsBreakdowns =
    isLayoutLoaded && layout.widgets.some((id) => BREAKDOWN_WIDGETS.has(id));

  const loadOverview = useCallback(
    (signal: AbortSignal) =>
      getAnalyticsOverview(
        { ...range, ...(interval === 'auto' ? {} : { interval }) },
        signal,
      ),
    [range, interval],
  );
  const loadTopProducts = useCallback(
    (signal: AbortSignal) =>
      getAnalyticsTopProducts({ ...range, locale }, signal),
    [range, locale],
  );
  const loadBreakdowns = useCallback(
    (signal: AbortSignal) =>
      getAnalyticsBreakdowns({ ...range, locale }, signal),
    [range, locale],
  );
  const loadLowStock = useCallback(
    (signal: AbortSignal) =>
      getAnalyticsLowStock({ locale, threshold }, signal),
    [locale, threshold],
  );

  // Sections of hidden widgets are not requested (key null).
  const overview = useAnalyticsSection(
    `${range.from}:${range.to}:${interval}`,
    loadOverview,
  );
  const topProducts = useAnalyticsSection(
    shows('topProducts') ? `${range.from}:${range.to}:${locale}` : null,
    loadTopProducts,
  );
  const breakdowns = useAnalyticsSection(
    needsBreakdowns ? `${range.from}:${range.to}:${locale}` : null,
    loadBreakdowns,
  );
  const lowStock = useAnalyticsSection(
    shows('lowStock') ? `${locale}:${threshold}` : null,
    loadLowStock,
  );

  const overviewData = overview.data;
  const topData = topProducts.data;
  const breakdownData = breakdowns.data;
  const topList = useMemo(
    () =>
      (topSort === 'revenue' ? topData?.byRevenue : topData?.byQuantity) ?? [],
    [topData, topSort],
  );

  const hasOrders = (overviewData?.totals.current.orders ?? 0) > 0;
  const hasActivity =
    hasOrders ||
    (overviewData?.series.some((point) => point.newCustomers > 0) ?? false);
  const hasFinance =
    overviewData !== undefined &&
    (Number(overviewData.totals.current.revenue) > 0 ||
      Number(overviewData.totals.current.otherIncome) > 0 ||
      Number(overviewData.totals.current.expenses) > 0);

  /** Data for a PDF report: what is on the page, the rest is loaded now. */
  const loadReportData = async (type: ReportType): Promise<ReportData> => {
    const needs = REPORT_NEEDS[type];
    const current = <T,>(section: { status: string; data: T | undefined }) =>
      section.status === 'success' ? section.data : undefined;

    const [overviewReport, top, stock, split, finance] = await Promise.all([
      current(overview) ??
        getAnalyticsOverview({
          ...range,
          ...(interval === 'auto' ? {} : { interval }),
        }),
      needs.topProducts
        ? (current(topProducts) ??
          getAnalyticsTopProducts({ ...range, locale }))
        : undefined,
      needs.lowStock
        ? (current(lowStock) ?? getAnalyticsLowStock({ locale, threshold }))
        : undefined,
      needs.breakdowns
        ? (current(breakdowns) ?? getAnalyticsBreakdowns({ ...range, locale }))
        : undefined,
      needs.finance ? getAllFinanceEntries(range) : undefined,
    ]);

    return {
      overview: overviewReport,
      topProducts: top,
      lowStock: stock,
      breakdowns: split,
      finance,
    };
  };

  const breakdownWidget = (
    id: AnalyticsWidgetId,
    title: string,
    subtitle: string,
    isEmpty: boolean,
    content: ReactNode,
  ) => (
    <WidgetCard
      key={id}
      title={title}
      subtitle={subtitle}
      status={breakdowns.status}
      hasData={Boolean(breakdownData)}
      isEmpty={isEmpty}
      emptyText={t('charts.empty')}
      onRetry={breakdowns.retry}
      skeleton={<SkeletonBlock className="h-56" />}
    >
      {breakdownData ? content : null}
    </WidgetCard>
  );

  const renderWidget = (id: AnalyticsWidgetId) => {
    const span = WIDE_WIDGETS.has(id) ? 'lg:col-span-2' : '';

    switch (id) {
      case 'salesChart':
        return (
          <WidgetCard
            key={id}
            title={t('charts.salesTitle')}
            subtitle={t('charts.salesSubtitle')}
            action={<SalesChartControls metric={metric} onChange={setMetric} />}
            status={overview.status}
            hasData={Boolean(overviewData)}
            isEmpty={!hasActivity}
            emptyText={t('charts.empty')}
            onRetry={overview.retry}
            skeleton={<SkeletonBlock className="h-56 sm:h-80" />}
            className={span}
          >
            {overviewData ? (
              <SalesChart
                overview={overviewData}
                format={format}
                metric={metric}
              />
            ) : null}
          </WidgetCard>
        );
      case 'financeChart':
        return (
          <WidgetCard
            key={id}
            title={t('widgets.financeChart')}
            subtitle={t('finance.chartSubtitle')}
            status={overview.status}
            hasData={Boolean(overviewData)}
            isEmpty={!hasFinance}
            emptyText={t('finance.chartEmpty')}
            onRetry={overview.retry}
            skeleton={<SkeletonBlock className="h-72" />}
            className={span}
          >
            {overviewData ? (
              <FinanceChart overview={overviewData} format={format} />
            ) : null}
          </WidgetCard>
        );
      case 'statusChart':
        return (
          <WidgetCard
            key={id}
            title={t('charts.statusTitle')}
            subtitle={t('charts.statusSubtitle')}
            status={overview.status}
            hasData={Boolean(overviewData)}
            isEmpty={!hasOrders}
            emptyText={t('charts.empty')}
            onRetry={overview.retry}
            skeleton={<SkeletonBlock className="h-56" />}
            className={span}
          >
            {overviewData ? (
              <OrdersStatusChart overview={overviewData} format={format} />
            ) : null}
          </WidgetCard>
        );
      case 'topProducts':
        return (
          <WidgetCard
            key={id}
            title={t('topProducts.title')}
            subtitle={t('topProducts.subtitle')}
            action={
              <TopProductsSortControl value={topSort} onChange={setTopSort} />
            }
            status={topProducts.status}
            hasData={Boolean(topData)}
            isEmpty={topList.length === 0}
            emptyText={t('topProducts.empty')}
            onRetry={topProducts.retry}
            skeleton={<ListSkeleton />}
            className={span}
          >
            <TopProductsList
              products={topList}
              sort={topSort}
              format={format}
            />
          </WidgetCard>
        );
      case 'lowStock':
        return (
          <WidgetCard
            key={id}
            title={t('lowStock.title')}
            subtitle={t('lowStock.subtitle', { threshold })}
            action={
              <div className="sm:w-28">
                <CustomSelect
                  ariaLabel={t('lowStock.threshold')}
                  value={String(threshold)}
                  onChange={(value) => setThreshold(Number(value))}
                  options={LOW_STOCK_THRESHOLDS.map((value) => ({
                    value: String(value),
                    label: `≤ ${value}`,
                  }))}
                />
              </div>
            }
            status={lowStock.status}
            hasData={Boolean(lowStock.data)}
            isEmpty={(lowStock.data?.items.length ?? 0) === 0}
            emptyText={t('lowStock.empty')}
            onRetry={lowStock.retry}
            skeleton={<ListSkeleton rows={4} />}
            className={span}
          >
            {lowStock.data ? <LowStockList lowStock={lowStock.data} /> : null}
          </WidgetCard>
        );
      case 'financeEntries':
        return (
          <FinanceEntriesPanel
            key={id}
            range={range}
            today={today}
            format={format}
            onChanged={overview.retry}
            className={span}
          />
        );
      case 'categoryRevenue':
        return breakdownWidget(
          id,
          t('widgets.categoryRevenue'),
          t('breakdowns.categorySubtitle'),
          (breakdownData?.byCategory.length ?? 0) === 0,
          breakdownData ? (
            <CategoryRevenueList
              categories={breakdownData.byCategory}
              format={format}
            />
          ) : null,
        );
      case 'paymentMethods':
        return breakdownWidget(
          id,
          t('breakdowns.paymentTitle'),
          t('breakdowns.ordersSubtitle'),
          !hasBreakdownOrders(breakdownData?.byPaymentMethod ?? []),
          breakdownData ? (
            <MethodBreakdown
              rows={breakdownData.byPaymentMethod}
              colors={paymentColors}
              labelKey="payment"
              format={format}
            />
          ) : null,
        );
      case 'deliveryMethods':
        return breakdownWidget(
          id,
          t('breakdowns.deliveryTitle'),
          t('breakdowns.ordersSubtitle'),
          !hasBreakdownOrders(breakdownData?.byDeliveryMethod ?? []),
          breakdownData ? (
            <MethodBreakdown
              rows={breakdownData.byDeliveryMethod}
              colors={deliveryColors}
              labelKey="delivery"
              format={format}
            />
          ) : null,
        );
      case 'customerTypes':
        return breakdownWidget(
          id,
          t('breakdowns.customerTypeTitle'),
          t('breakdowns.ordersSubtitle'),
          !hasBreakdownOrders(breakdownData?.byCustomerType ?? []),
          breakdownData ? (
            <MethodBreakdown
              rows={breakdownData.byCustomerType}
              colors={customerTypeColors}
              labelKey="customerType"
              format={format}
            />
          ) : null,
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
            {t('title')}
          </h1>
          <p className="mt-1 text-sm text-gray-600 sm:text-base">
            {t('description')}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
          <button
            type="button"
            onClick={() => setIsCustomizing(true)}
            className={secondaryButtonClass}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="size-4"
            >
              <path
                d="M4 6h10m4 0h2M4 12h4m4 0h8M4 18h12m4 0h0M14 4v4M8 10v4m8 2v4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            {t('customize.open')}
          </button>
          <ExportPdfButton loadReportData={loadReportData} format={format} />
        </div>
      </div>

      <PeriodFilter
        choice={choice}
        range={range}
        interval={interval}
        today={today}
        onPresetChange={(preset) => {
          setChoice(preset);
          setRange(resolvePreset(preset, today));
        }}
        onCustomRange={(nextRange) => {
          setChoice('custom');
          setRange(nextRange);
        }}
        onIntervalChange={setIntervalChoice}
      />

      <p className="text-sm text-gray-500">
        <span className="font-medium text-gray-700">
          {formatRange(range, locale)}
        </span>
        {overviewData && overview.status === 'success' ? (
          <>
            {' · '}
            {t('period.comparedWith', {
              range: formatRange(overviewData.previousPeriod, locale),
            })}
          </>
        ) : null}
      </p>

      {layout.kpis.length > 0 ? (
        <WidgetCard
          title={t('kpi.title')}
          status={overview.status}
          hasData={Boolean(overviewData)}
          onRetry={overview.retry}
          skeleton={<KpiSkeleton count={layout.kpis.length} />}
          variant="plain"
        >
          {overviewData ? (
            <KpiGrid
              overview={overviewData}
              kpis={layout.kpis}
              format={format}
            />
          ) : null}
        </WidgetCard>
      ) : null}

      {!isLayoutLoaded ? (
        <div
          className="grid gap-5 sm:gap-6 lg:grid-cols-3"
          aria-busy="true"
          aria-label={t('states.loading')}
        >
          <div className="h-72 animate-pulse rounded-2xl bg-gray-100 lg:col-span-2" />
          <div className="h-72 animate-pulse rounded-2xl bg-gray-100" />
        </div>
      ) : layout.widgets.length > 0 ? (
        <div className="grid grid-flow-row-dense gap-5 sm:gap-6 lg:grid-cols-3">
          {layout.widgets.map(renderWidget)}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-gray-200 p-8 text-center">
          <p className="text-sm text-gray-500">
            {t('customize.emptyDashboard')}
          </p>
          <button
            type="button"
            onClick={() => setIsCustomizing(true)}
            className={`${secondaryButtonClass} mt-4`}
          >
            {t('customize.open')}
          </button>
        </div>
      )}

      {isCustomizing ? (
        <DashboardCustomizer
          layout={layout}
          onClose={() => setIsCustomizing(false)}
          onSave={saveLayout}
        />
      ) : null}
    </div>
  );
}
