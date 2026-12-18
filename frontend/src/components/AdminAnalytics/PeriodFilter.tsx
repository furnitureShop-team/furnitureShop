'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { CustomSelect } from '@/components/CustomSelect';
import {
  MAX_PERIOD_DAYS,
  periodPresets,
  validateRange,
  type AnalyticsInterval,
  type DateRange,
  type PeriodPreset,
} from '@/lib/analyticsPeriod';

export type PeriodChoice = PeriodPreset | 'custom';
export type IntervalChoice = AnalyticsInterval | 'auto';

interface PeriodFilterProps {
  choice: PeriodChoice;
  range: DateRange;
  interval: IntervalChoice;
  today: string;
  onPresetChange: (preset: PeriodPreset) => void;
  onCustomRange: (range: DateRange) => void;
  onIntervalChange: (interval: IntervalChoice) => void;
}

export function PeriodFilter({
  choice,
  range,
  interval,
  today,
  onPresetChange,
  onCustomRange,
  onIntervalChange,
}: PeriodFilterProps) {
  const t = useTranslations('AdminAnalytics.period');
  const [isCustomOpen, setIsCustomOpen] = useState(choice === 'custom');
  const [draft, setDraft] = useState<DateRange>(range);
  const [error, setError] = useState<string | null>(null);

  const openCustom = () => {
    setDraft(range);
    setError(null);
    setIsCustomOpen(true);
  };

  const applyCustom = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const problem = validateRange(draft);

    if (problem) {
      setError(
        problem === 'tooLong'
          ? t('errorTooLong', { days: MAX_PERIOD_DAYS })
          : problem === 'order'
            ? t('errorOrder')
            : t('errorMissing'),
      );
      return;
    }

    setError(null);
    onCustomRange(draft);
  };

  const chipClass = (isActive: boolean) =>
    `shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium whitespace-nowrap transition ${
      isActive
        ? 'analytics-chip-active'
        : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300 hover:text-gray-900'
    }`;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label={t('label')}
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        >
          {periodPresets.map((preset) => {
            const isActive = choice === preset && !isCustomOpen;
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  setIsCustomOpen(false);
                  setError(null);
                  onPresetChange(preset);
                }}
                className={chipClass(isActive)}
              >
                {t(preset)}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={isCustomOpen}
            aria-expanded={isCustomOpen}
            onClick={openCustom}
            className={chipClass(isCustomOpen)}
          >
            {t('custom')}
          </button>
        </div>

        <div className="flex items-center gap-2 lg:w-60">
          <span className="shrink-0 text-sm text-gray-500">
            {t('interval')}
          </span>
          <CustomSelect
            ariaLabel={t('interval')}
            value={interval}
            onChange={(value) => onIntervalChange(value as IntervalChoice)}
            options={[
              { value: 'auto', label: t('intervalAuto') },
              { value: 'day', label: t('intervalDay') },
              { value: 'week', label: t('intervalWeek') },
              { value: 'month', label: t('intervalMonth') },
            ]}
          />
        </div>
      </div>

      {isCustomOpen ? (
        <form
          onSubmit={applyCustom}
          noValidate
          className="grid gap-3 rounded-2xl border border-gray-200 bg-white p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        >
          <label className="flex flex-col gap-1 text-sm text-gray-700">
            {t('from')}
            <input
              type="date"
              value={draft.from}
              max={today}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  from: event.target.value,
                }))
              }
              className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-gray-700">
            {t('to')}
            <input
              type="date"
              value={draft.to}
              max={today}
              onChange={(event) =>
                setDraft((current) => ({ ...current, to: event.target.value }))
              }
              className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 py-2"
            />
          </label>
          <button
            type="submit"
            className="analytics-primary-button min-h-11 rounded-xl px-5 py-2.5 text-sm font-semibold transition"
          >
            {t('apply')}
          </button>
          {error ? (
            <p role="alert" className="text-sm text-red-700 sm:col-span-3">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
