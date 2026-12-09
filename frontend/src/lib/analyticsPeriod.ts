/**
 * Period helpers for the admin analytics page. Dates are calendar days
 * (YYYY-MM-DD) in the store time zone, the same way the API groups them.
 */

export const STORE_TIME_ZONE = 'Asia/Bishkek';
export const MAX_PERIOD_DAYS = 366;

export const periodPresets = [
  'last7',
  'last30',
  'last90',
  'thisWeek',
  'thisMonth',
  'lastMonth',
  'thisYear',
] as const;

export type PeriodPreset = (typeof periodPresets)[number];

export type AnalyticsInterval = 'day' | 'week' | 'month';

export interface DateRange {
  from: string;
  to: string;
}

export type RangeError = 'missing' | 'order' | 'tooLong';

const DAY_MS = 86_400_000;

function toUtcDay(date: string): number {
  const [year, month, day] = date.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function fromUtcDay(value: number): string {
  return new Date(value).toISOString().slice(0, 10);
}

export function shiftDate(date: string, days: number): string {
  return fromUtcDay(toUtcDay(date) + days * DAY_MS);
}

/** Today in the store time zone, whatever the browser time zone is. */
export function todayInStore(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: STORE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function daysInRange({ from, to }: DateRange): number {
  return Math.round((toUtcDay(to) - toUtcDay(from)) / DAY_MS) + 1;
}

export function resolvePreset(preset: PeriodPreset, today: string): DateRange {
  const year = today.slice(0, 4);

  switch (preset) {
    case 'last7':
      return { from: shiftDate(today, -6), to: today };
    case 'last30':
      return { from: shiftDate(today, -29), to: today };
    case 'last90':
      return { from: shiftDate(today, -89), to: today };
    case 'thisWeek': {
      const weekday = new Date(toUtcDay(today)).getUTCDay();
      return { from: shiftDate(today, -((weekday + 6) % 7)), to: today };
    }
    case 'thisMonth':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'lastMonth': {
      const firstOfThisMonth = `${today.slice(0, 7)}-01`;
      const lastOfPreviousMonth = shiftDate(firstOfThisMonth, -1);
      return {
        from: `${lastOfPreviousMonth.slice(0, 7)}-01`,
        to: lastOfPreviousMonth,
      };
    }
    case 'thisYear':
      return { from: `${year}-01-01`, to: today };
    default: {
      const unknownPreset: never = preset;
      throw new Error(`Unknown period preset: ${String(unknownPreset)}`);
    }
  }
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function validateRange(range: Partial<DateRange>): RangeError | null {
  if (
    !range.from ||
    !range.to ||
    !DATE_ONLY.test(range.from) ||
    !DATE_ONLY.test(range.to)
  ) {
    return 'missing';
  }
  if (range.from > range.to) return 'order';
  if (daysInRange(range as DateRange) > MAX_PERIOD_DAYS) return 'tooLong';
  return null;
}

/** Same rule as the API, so labels and the chart agree. */
export function defaultInterval(days: number): AnalyticsInterval {
  if (days <= 31) return 'day';
  if (days <= 120) return 'week';
  return 'month';
}

/**
 * Relative change from the previous period. null when it cannot be expressed
 * as a percentage (there was nothing in the previous period).
 */
export function percentChange(
  current: number,
  previous: number,
): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function utcDate(date: string): Date {
  return new Date(toUtcDay(date));
}

export function formatDay(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(utcDate(date));
}

export function formatFullDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(date));
}

export function formatRange(range: DateRange, locale: string): string {
  if (range.from === range.to) return formatFullDate(range.from, locale);
  return `${formatFullDate(range.from, locale)} – ${formatFullDate(range.to, locale)}`;
}

/** Short label of a chart bucket that starts on `date`. */
export function formatBucket(
  date: string,
  interval: AnalyticsInterval,
  locale: string,
): string {
  if (interval === 'month') {
    return new Intl.DateTimeFormat(locale, {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(utcDate(date));
  }
  if (interval === 'week') {
    return `${formatDay(date, locale)} – ${formatDay(shiftDate(date, 6), locale)}`;
  }
  return formatDay(date, locale);
}
