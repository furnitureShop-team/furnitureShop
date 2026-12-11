'use client';

import { Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ChartTooltipBox } from './ChartTooltip';
import type { AnalyticsFormat } from './useAnalyticsFormat';

export interface DonutItem {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Second line under the label, e.g. revenue */
  detail?: string;
}

interface DonutBreakdownProps {
  items: DonutItem[];
  centerLabel: string;
  ariaLabel: string;
  valueLabel: string;
  format: AnalyticsFormat;
  formatValue?: (value: number) => string;
}

/**
 * Donut with a legend. Side by side when the widget is wide enough
 * (container query), stacked in narrow columns and on phones.
 */
export function DonutBreakdown({
  items,
  centerLabel,
  ariaLabel,
  valueLabel,
  format,
  formatValue = format.number,
}: DonutBreakdownProps) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const data = items.map((item) => ({
    ...item,
    name: item.label,
    fill: item.color,
    share: total > 0 ? (item.value / total) * 100 : 0,
  }));

  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-5 @md:flex-row @md:items-center @md:gap-6">
        <div
          role="img"
          aria-label={ariaLabel}
          className="relative size-40 shrink-0 sm:size-44"
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data.filter((item) => item.value > 0)}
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
                  const item = payload?.[0]?.payload as
                    (typeof data)[number] | undefined;
                  if (!active || !item) return null;
                  return (
                    <ChartTooltipBox
                      title={item.label}
                      rows={[
                        {
                          label: valueLabel,
                          value: `${formatValue(item.value)} · ${format.share(item.share)}`,
                          color: item.color,
                        },
                      ]}
                    />
                  );
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <span className="max-w-full truncate text-xl font-bold text-gray-900 tabular-nums">
              {formatValue(total)}
            </span>
            <span className="text-xs text-gray-500">{centerLabel}</span>
          </div>
        </div>

        <ul className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2.5 text-sm">
          {data.map((item) => (
            <li key={item.key} className="contents">
              <span
                aria-hidden="true"
                className="size-3 rounded-full"
                style={{ backgroundColor: item.color }}
              />
              <span className="min-w-0">
                <span className="block truncate text-gray-700">
                  {item.label}
                </span>
                {item.detail ? (
                  <span className="block truncate text-xs text-gray-500">
                    {item.detail}
                  </span>
                ) : null}
              </span>
              <span className="text-right font-semibold text-gray-900 tabular-nums">
                {formatValue(item.value)}
              </span>
              <span className="w-12 text-right text-gray-500 tabular-nums">
                {format.share(Math.round(item.share))}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
