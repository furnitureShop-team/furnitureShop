'use client';

import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CustomSelect } from '@/components/CustomSelect';
import {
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
import { ExportPdfButton } from './ExportPdfButton';
import { KpiGrid } from './KpiGrid';
import { LowStockList } from './LowStockList';
import { OrdersStatusChart } from './OrdersStatusChart';
import {
  PeriodFilter,
  type IntervalChoice,
  type PeriodChoice,
} from './PeriodFilter';
import { SalesChart, SalesChartControls, type SalesMetric } from './SalesChart';
import {
  TopProductsList,
  TopProductsSortControl,
  type TopProductsSort,
} from './TopProductsList';
import { useAnalyticsFormat } from './useAnalyticsFormat';
import { useAnalyticsSection } from './useAnalyticsSection';
import { SkeletonBlock, WidgetCard } from './WidgetCard';

const DEFAULT_PRESET = 'last30';
const LOW_STOCK_THRESHOLDS = [0, 3, 5, 10, 20];

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, index) => (
        <SkeletonBlock key={index} className="h-36" />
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

  const [today] = useState(() => todayInStore());
  const [choice, setChoice] = useState<PeriodChoice>(DEFAULT_PRESET);
  const [range, setRange] = useState<DateRange>(() =>
    resolvePreset(DEFAULT_PRESET, todayInStore()),
  );
  const [interval, setIntervalChoice] = useState<IntervalChoice>('auto');
  const [metric, setMetric] = useState<SalesMetric>('revenue');
  const [topSort, setTopSort] = useState<TopProductsSort>('revenue');
  const [threshold, setThreshold] = useState(5);

  const loadOverview = useCallback(
    (signal: AbortSignal) =>
      getAnalyticsOverview(
        {
          ...range,
          ...(interval === 'auto' ? {} : { interval }),
        },
        signal,
      ),
    [range, interval],
  );
  const loadTopProducts = useCallback(
    (signal: AbortSignal) =>
      getAnalyticsTopProducts({ ...range, locale }, signal),
    [range, locale],
  );
  const loadLowStock = useCallback(
    (signal: AbortSignal) =>
      getAnalyticsLowStock({ locale, threshold }, signal),
    [locale, threshold],
  );

  const overview = useAnalyticsSection(
    `${range.from}:${range.to}:${interval}`,
    loadOverview,
  );
  const topProducts = useAnalyticsSection(
    `${range.from}:${range.to}:${locale}`,
    loadTopProducts,
  );
  const lowStock = useAnalyticsSection(`${locale}:${threshold}`, loadLowStock);

  const overviewData = overview.data;
  const topData = topProducts.data;
  const topList = useMemo(
    () =>
      (topSort === 'revenue' ? topData?.byRevenue : topData?.byQuantity) ?? [],
    [topData, topSort],
  );

  const hasOrders = (overviewData?.totals.current.orders ?? 0) > 0;
  const hasActivity =
    hasOrders ||
    (overviewData?.series.some((point) => point.newCustomers > 0) ?? false);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">
            {t('title')}
          </h1>
          <p className="mt-1 text-gray-600">{t('description')}</p>
        </div>
        <ExportPdfButton
          overview={overview.status === 'success' ? overviewData : undefined}
          topProducts={topProducts.status === 'success' ? topData : undefined}
          lowStock={lowStock.status === 'success' ? lowStock.data : undefined}
          format={format}
        />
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

      <WidgetCard
        title={t('kpi.title')}
        status={overview.status}
        hasData={Boolean(overviewData)}
        onRetry={overview.retry}
        skeleton={<KpiSkeleton />}
        variant="plain"
      >
        {overviewData ? (
          <KpiGrid overview={overviewData} format={format} />
        ) : null}
      </WidgetCard>

      <div className="grid gap-6 lg:grid-cols-3">
        <WidgetCard
          title={t('charts.salesTitle')}
          subtitle={t('charts.salesSubtitle')}
          action={<SalesChartControls metric={metric} onChange={setMetric} />}
          status={overview.status}
          hasData={Boolean(overviewData)}
          isEmpty={!hasActivity}
          emptyText={t('charts.empty')}
          onRetry={overview.retry}
          skeleton={<SkeletonBlock className="h-64 sm:h-80" />}
          className="lg:col-span-2"
        >
          {overviewData ? (
            <SalesChart
              overview={overviewData}
              format={format}
              metric={metric}
            />
          ) : null}
        </WidgetCard>

        <WidgetCard
          title={t('charts.statusTitle')}
          subtitle={t('charts.statusSubtitle')}
          status={overview.status}
          hasData={Boolean(overviewData)}
          isEmpty={!hasOrders}
          emptyText={t('charts.empty')}
          onRetry={overview.retry}
          skeleton={<SkeletonBlock className="h-64" />}
        >
          {overviewData ? (
            <OrdersStatusChart overview={overviewData} format={format} />
          ) : null}
        </WidgetCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <WidgetCard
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
          className="lg:col-span-2"
        >
          <TopProductsList products={topList} sort={topSort} format={format} />
        </WidgetCard>

        <WidgetCard
          title={t('lowStock.title')}
          subtitle={t('lowStock.subtitle', { threshold })}
          action={
            <div className="w-28">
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
        >
          {lowStock.data ? <LowStockList lowStock={lowStock.data} /> : null}
        </WidgetCard>
      </div>
    </div>
  );
}
