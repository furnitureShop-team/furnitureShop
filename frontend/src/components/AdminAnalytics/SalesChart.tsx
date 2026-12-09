'use client';

import { useId, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsOverview } from '@/lib/adminAnalyticsApi';
import { formatBucket } from '@/lib/analyticsPeriod';
import { ChartTooltipBox } from './ChartTooltip';
import { chartTheme } from './chartTheme';
import { SegmentedControl } from './SegmentedControl';
import type { AnalyticsFormat } from './useAnalyticsFormat';

export type SalesMetric = 'revenue' | 'orders' | 'customers';

interface ChartPoint {
  label: string;
  revenue: number;
  deliveredOrders: number;
  otherOrders: number;
  orders: number;
  newCustomers: number;
}

interface SalesChartProps {
  overview: AnalyticsOverview;
  format: AnalyticsFormat;
  metric: SalesMetric;
}

export function SalesChartControls({
  metric,
  onChange,
}: {
  metric: SalesMetric;
  onChange: (metric: SalesMetric) => void;
}) {
  const t = useTranslations('AdminAnalytics.charts');

  return (
    <SegmentedControl
      label={t('metric')}
      value={metric}
      onChange={onChange}
      options={[
        { value: 'revenue', label: t('revenue') },
        { value: 'orders', label: t('orders') },
        { value: 'customers', label: t('newCustomers') },
      ]}
    />
  );
}

export function SalesChart({ overview, format, metric }: SalesChartProps) {
  const t = useTranslations('AdminAnalytics.charts');
  const gradientId = useId().replace(/:/g, '');
  const { interval } = overview.period;

  const data = useMemo<ChartPoint[]>(
    () =>
      overview.series.map((point) => ({
        label: formatBucket(point.date, interval, format.locale),
        revenue: Number(point.revenue),
        deliveredOrders: point.deliveredOrders,
        otherOrders: point.orders - point.deliveredOrders,
        orders: point.orders,
        newCustomers: point.newCustomers,
      })),
    [overview.series, interval, format.locale],
  );

  const rowsFor = (point: ChartPoint) => {
    if (metric === 'revenue') {
      return [
        {
          label: t('revenue'),
          value: format.money(point.revenue),
          color: chartTheme.revenue,
        },
        {
          label: t('deliveredOrders'),
          value: format.number(point.deliveredOrders),
          color: chartTheme.delivered,
        },
      ];
    }
    if (metric === 'orders') {
      return [
        {
          label: t('deliveredOrders'),
          value: format.number(point.deliveredOrders),
          color: chartTheme.delivered,
        },
        {
          label: t('otherOrders'),
          value: format.number(point.otherOrders),
          color: chartTheme.orders,
        },
        {
          label: t('orders'),
          value: format.number(point.orders),
          color: 'transparent',
        },
      ];
    }
    return [
      {
        label: t('newCustomers'),
        value: format.number(point.newCustomers),
        color: chartTheme.customers,
      },
    ];
  };

  const metricLabel =
    metric === 'revenue'
      ? t('revenue')
      : metric === 'orders'
        ? t('orders')
        : t('newCustomers');

  return (
    <div>
      <div
        role="img"
        aria-label={t('chartSummary', {
          metric: metricLabel,
          count: data.length,
        })}
        className="h-64 w-full sm:h-80"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={chartTheme.revenue}
                  stopOpacity={0.35}
                />
                <stop
                  offset="100%"
                  stopColor={chartTheme.revenue}
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke={chartTheme.grid}
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="label"
              tick={{ fill: chartTheme.axis, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              minTickGap={20}
              interval="preserveStartEnd"
            />
            <YAxis
              width={48}
              tick={{ fill: chartTheme.axis, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              allowDecimals={metric === 'revenue'}
              tickFormatter={(value: number) =>
                metric === 'revenue'
                  ? format.compactMoney(value)
                  : format.number(value)
              }
            />
            <Tooltip
              cursor={{ fill: chartTheme.cursor }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as ChartPoint | undefined;
                if (!active || !point) return null;
                return (
                  <ChartTooltipBox title={point.label} rows={rowsFor(point)} />
                );
              }}
            />
            {metric === 'revenue' ? (
              <Area
                type="monotone"
                dataKey="revenue"
                name={t('revenue')}
                stroke={chartTheme.revenue}
                strokeWidth={2.5}
                fill={`url(#${gradientId})`}
                activeDot={{ r: 5, strokeWidth: 0 }}
              />
            ) : null}
            {metric === 'orders' ? (
              <Bar
                dataKey="deliveredOrders"
                name={t('deliveredOrders')}
                stackId="orders"
                fill={chartTheme.delivered}
                maxBarSize={36}
              />
            ) : null}
            {metric === 'orders' ? (
              <Bar
                dataKey="otherOrders"
                name={t('otherOrders')}
                stackId="orders"
                fill={chartTheme.orders}
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
              />
            ) : null}
            {metric === 'customers' ? (
              <Bar
                dataKey="newCustomers"
                name={t('newCustomers')}
                fill={chartTheme.customers}
                radius={[6, 6, 0, 0]}
                maxBarSize={36}
              />
            ) : null}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {metric === 'orders' ? (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-500">
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full"
              style={{ backgroundColor: chartTheme.delivered }}
            />
            {t('deliveredOrders')}
          </li>
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full"
              style={{ backgroundColor: chartTheme.orders }}
            />
            {t('otherOrders')}
          </li>
        </ul>
      ) : null}
    </div>
  );
}
