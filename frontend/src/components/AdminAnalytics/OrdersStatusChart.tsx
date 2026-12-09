'use client';

import { useTranslations } from 'next-intl';
import { Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { AnalyticsOverview } from '@/lib/adminAnalyticsApi';
import { ChartTooltipBox } from './ChartTooltip';
import { statusColors } from './chartTheme';
import type { AnalyticsFormat } from './useAnalyticsFormat';

interface OrdersStatusChartProps {
  overview: AnalyticsOverview;
  format: AnalyticsFormat;
}

export function OrdersStatusChart({
  overview,
  format,
}: OrdersStatusChartProps) {
  const t = useTranslations('AdminAnalytics');
  const total = overview.ordersByStatus.reduce(
    (sum, entry) => sum + entry.count,
    0,
  );

  const data = overview.ordersByStatus.map((entry) => ({
    status: entry.status,
    name: t(`status.${entry.status}`),
    value: entry.count,
    share: total > 0 ? (entry.count / total) * 100 : 0,
    fill: statusColors[entry.status],
  }));

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row lg:flex-col xl:flex-row">
      <div
        role="img"
        aria-label={t('charts.statusSummary', { total })}
        className="relative size-48 shrink-0"
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data.filter((entry) => entry.value > 0)}
              dataKey="value"
              nameKey="name"
              innerRadius="68%"
              outerRadius="100%"
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
            />
            <Tooltip
              content={({ active, payload }) => {
                const entry = payload?.[0]?.payload as
                  (typeof data)[number] | undefined;
                if (!active || !entry) return null;
                return (
                  <ChartTooltipBox
                    title={entry.name}
                    rows={[
                      {
                        label: t('charts.orders'),
                        value: `${format.number(entry.value)} · ${Math.round(entry.share)}%`,
                        color: entry.fill,
                      },
                    ]}
                  />
                );
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-gray-900 tabular-nums">
            {format.number(total)}
          </span>
          <span className="text-xs text-gray-500">
            {t('charts.totalOrders')}
          </span>
        </div>
      </div>

      <ul className="w-full space-y-2.5">
        {data.map((entry) => (
          <li key={entry.status} className="flex items-center gap-3 text-sm">
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: entry.fill }}
            />
            <span className="min-w-0 flex-1 truncate text-gray-700">
              {entry.name}
            </span>
            <span className="font-semibold text-gray-900 tabular-nums">
              {format.number(entry.value)}
            </span>
            <span className="w-12 text-right text-gray-500 tabular-nums">
              {Math.round(entry.share)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
