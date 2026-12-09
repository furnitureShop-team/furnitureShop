'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import type { AnalyticsOverview } from '@/lib/adminAnalyticsApi';
import { percentChange } from '@/lib/analyticsPeriod';
import { KPI_DEFINITIONS } from './kpiDefinitions';
import type { AnalyticsFormat } from './useAnalyticsFormat';

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const id = useId().replace(/:/g, '');

  return (
    <div aria-hidden="true" className="h-10 w-full">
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

export function DeltaBadge({
  current,
  previous,
}: {
  current: number;
  previous: number;
}) {
  const t = useTranslations('AdminAnalytics.kpi');
  const locale = useLocale();
  const change = percentChange(current, previous);
  const percent = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
  });

  if (change === null) {
    return (
      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
        {t('newValue')}
      </span>
    );
  }

  if (Math.abs(change) < 0.05) {
    return (
      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-500">
        {t('noChange')}
      </span>
    );
  }

  const isUp = change > 0;
  const value = `${percent.format(Math.abs(change))}%`;

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
        isUp ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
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

export function KpiGrid({
  overview,
  format,
}: {
  overview: AnalyticsOverview;
  format: AnalyticsFormat;
}) {
  const t = useTranslations('AdminAnalytics.kpi');
  const { current, previous } = overview.totals;

  return (
    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 xl:grid-cols-3">
      {KPI_DEFINITIONS.map((kpi) => {
        const currentValue = Number(current[kpi.key]);
        const previousValue = Number(previous[kpi.key]);
        const show = (value: number) =>
          kpi.kind === 'money' ? format.money(value) : format.number(value);

        return (
          <article
            key={kpi.key}
            className="flex min-w-0 flex-col rounded-2xl border border-gray-200 bg-white p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm text-gray-500">{t(kpi.key)}</h3>
              <DeltaBadge current={currentValue} previous={previousValue} />
            </div>
            <p className="mt-2 text-xl font-bold break-words text-gray-900 tabular-nums sm:text-2xl">
              {show(currentValue)}
            </p>
            <p className="mt-1 text-xs text-gray-500">
              {t('previous', { value: show(previousValue) })}
            </p>
            {kpi.spark && overview.series.length > 1 ? (
              <div className="mt-3">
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
