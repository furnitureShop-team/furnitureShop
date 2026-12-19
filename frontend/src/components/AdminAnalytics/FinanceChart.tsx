'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsOverview } from '@/lib/adminAnalyticsApi';
import { formatBucket } from '@/lib/analyticsPeriod';
import { ChartTooltipBox } from './ChartTooltip';
import { chartTheme } from './chartTheme';
import type { AnalyticsFormat } from './useAnalyticsFormat';

interface FinancePoint {
  label: string;
  income: number;
  expenses: number;
  profit: number;
}

/** Income (sales + other income) against expenses, with the resulting profit. */
export function FinanceChart({
  overview,
  format,
}: {
  overview: AnalyticsOverview;
  format: AnalyticsFormat;
}) {
  const t = useTranslations('AdminAnalytics.finance');
  const { current } = overview.totals;
  const { interval } = overview.period;

  const data = useMemo<FinancePoint[]>(
    () =>
      overview.series.map((point) => {
        const income = Number(point.revenue) + Number(point.otherIncome);
        const expenses = Number(point.expenses);
        return {
          label: formatBucket(point.date, interval, format.locale),
          income,
          expenses,
          profit: income - expenses,
        };
      }),
    [overview.series, interval, format.locale],
  );

  const totalIncome = Number(current.revenue) + Number(current.otherIncome);
  const profit = Number(current.netProfit);

  const stats = [
    { label: t('income'), value: totalIncome, color: chartTheme.income },
    {
      label: t('expenses'),
      value: Number(current.expenses),
      color: chartTheme.expenses,
    },
    { label: t('profit'), value: profit, color: chartTheme.profit },
  ];

  return (
    <div>
      <dl className="mb-4 grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-gray-100 bg-gray-50 px-3 py-2"
          >
            <dt className="flex items-center gap-2 text-xs text-gray-500">
              <span
                aria-hidden="true"
                className="size-2.5 rounded-full"
                style={{ backgroundColor: stat.color }}
              />
              {stat.label}
            </dt>
            <dd
              className={`mt-0.5 text-base font-bold tabular-nums sm:text-lg ${
                stat.value < 0 ? 'text-red-700' : 'text-gray-900'
              }`}
            >
              {format.money(stat.value)}
            </dd>
          </div>
        ))}
      </dl>

      <div
        role="img"
        aria-label={t('chartSummary', { count: data.length })}
        className="h-56 w-full sm:h-72"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 8, right: 4, left: 0, bottom: 0 }}
          >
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
              tickFormatter={(value: number) => format.compactMoney(value)}
            />
            <Tooltip
              cursor={{ fill: chartTheme.cursor }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as FinancePoint | undefined;
                if (!active || !point) return null;
                return (
                  <ChartTooltipBox
                    title={point.label}
                    rows={[
                      {
                        label: t('income'),
                        value: format.money(point.income),
                        color: chartTheme.income,
                      },
                      {
                        label: t('expenses'),
                        value: format.money(point.expenses),
                        color: chartTheme.expenses,
                      },
                      {
                        label: t('profit'),
                        value: format.money(point.profit),
                        color: chartTheme.profit,
                      },
                    ]}
                  />
                );
              }}
            />
            <Bar
              dataKey="income"
              name={t('income')}
              fill={chartTheme.income}
              radius={[4, 4, 0, 0]}
              maxBarSize={22}
            />
            <Bar
              dataKey="expenses"
              name={t('expenses')}
              fill={chartTheme.expenses}
              radius={[4, 4, 0, 0]}
              maxBarSize={22}
            />
            <Line
              type="monotone"
              dataKey="profit"
              name={t('profit')}
              stroke={chartTheme.profit}
              strokeWidth={2.5}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-3 text-xs text-gray-500">{t('note')}</p>
    </div>
  );
}
