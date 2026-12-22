'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import type { AnalyticsOverview } from '@/lib/adminAnalyticsApi';
import { percentChange } from '@/lib/analyticsPeriod';
import type { AnalyticsKpiId } from './dashboardCatalog';
import { KPI_DEFINITIONS, type KpiDefinition } from './kpiDefinitions';
import type { AnalyticsFormat } from './useAnalyticsFormat';

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const id = useId().replace(/:/g, '');

  return (
    <div aria-hidden="true" className="h-9 w-full sm:h-10">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={values.map((value, index) => ({ index, value }))}
          margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
          accessibilityLayer={false}
        >
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.3} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={1.75}
            fill={`url(#${id})`}
            isAnimationActive={false}
            dot={false}
            activeDot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Change against the previous period. Rates show the difference in
 * percentage points; other metrics show the relative change.
 */
export function DeltaBadge({
  current,
  previous,
  kind,
  goodWhenUp = true,
}: {
  current: number;
  previous: number;
  kind: KpiDefinition['kind'];
  goodWhenUp?: boolean;
}) {
  const t = useTranslations('AdminAnalytics.kpi');
  const locale = useLocale();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  // A duration of 0 means "no answered chats": nothing to compare.
  if (kind === 'duration' && current <= 0) return null;
  const change =
    kind === 'percent' ? current - previous : percentChange(current, previous);

  if (change === null) {
    return (
      <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
        {t('newValue')}
      </span>
    );
  }

  if (Math.abs(change) < 0.05) {
    return (
      <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-500">
        {t('noChange')}
      </span>
    );
  }

  const isUp = change > 0;
  const isGood = isUp === goodWhenUp;
  const value =
    kind === 'percent'
      ? t('points', { value: number.format(Math.abs(change)) })
      : `${number.format(Math.abs(change))}%`;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums ${
        isGood ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
      }`}
    >
      <span aria-hidden="true">{isUp ? '↑' : '↓'}</span>
      <span className="sr-only">
        {isUp ? t('increase', { value }) : t('decrease', { value })}
      </span>
      <span aria-hidden="true">{value}</span>
    </span>
  );
}

export function formatKpiValue(
  kpi: KpiDefinition,
  value: number,
  format: AnalyticsFormat,
) {
  if (kpi.kind === 'money') return format.money(value);
  if (kpi.kind === 'percent') return format.share(value);
  if (kpi.kind === 'duration') return format.duration(value);
  return format.number(value);
}

export function KpiGrid({
  overview,
  kpis,
  format,
}: {
  overview: AnalyticsOverview;
  kpis: AnalyticsKpiId[];
  format: AnalyticsFormat;
}) {
  const t = useTranslations('AdminAnalytics.kpi');
  const { current, previous } = overview.totals;

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-4">
      {kpis.map((id) => {
        const kpi = KPI_DEFINITIONS[id];
        const currentValue = kpi.value(current);
        const previousValue = kpi.value(previous);

        return (
          <article
            key={id}
            className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-3 sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-1.5">
              <h3 className="min-w-0 text-xs text-gray-500 sm:text-sm">
                {t(id)}
              </h3>
              <DeltaBadge
                current={currentValue}
                previous={previousValue}
                kind={kpi.kind}
                goodWhenUp={kpi.goodWhenUp}
              />
            </div>
            <p className="mt-2 text-lg leading-tight font-bold break-words text-gray-900 tabular-nums sm:text-2xl">
              {formatKpiValue(kpi, currentValue, format)}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {t('previous', {
                value: formatKpiValue(kpi, previousValue, format),
              })}
            </p>
            {kpi.spark && overview.series.length > 1 ? (
              <div className="mt-auto pt-3">
                <Sparkline
                  values={overview.series.map(kpi.spark)}
                  color={kpi.color}
                />
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
