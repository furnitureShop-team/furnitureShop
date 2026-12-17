import { BUSINESS_TIME_ZONE } from '../orders/order-date-range.js';

export const ANALYTICS_TIME_ZONE = BUSINESS_TIME_ZONE;
export const MAX_ANALYTICS_RANGE_DAYS = 366;

export const analyticsIntervals = ['day', 'week', 'month'] as const;
export type AnalyticsInterval = (typeof analyticsIntervals)[number];

export interface DatePeriod {
  from: string;
  to: string;
}

const DAY_MS = 86_400_000;

// Calendar dates (YYYY-MM-DD) are handled in UTC arithmetic, so the result does
// not depend on the server time zone. Store time zone is applied in SQL.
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

/** Number of calendar days in the period, both ends included. */
export function daysInPeriod({ from, to }: DatePeriod): number {
  return Math.round((toUtcDay(to) - toUtcDay(from)) / DAY_MS) + 1;
}

/** The period of the same length that ends the day before `from`. */
export function previousPeriod(period: DatePeriod): DatePeriod {
  const days = daysInPeriod(period);
  return {
    from: shiftDate(period.from, -days),
    to: shiftDate(period.from, -1),
  };
}

export function defaultInterval(days: number): AnalyticsInterval {
  if (days <= 31) return 'day';
  if (days <= 120) return 'week';
  return 'month';
}

/** First day of the bucket that contains `date`; weeks start on Monday like date_trunc('week'). */
export function bucketStart(date: string, interval: AnalyticsInterval): string {
  if (interval === 'day') return date;
  if (interval === 'month') return `${date.slice(0, 7)}-01`;

  const weekday = new Date(toUtcDay(date)).getUTCDay();
  return shiftDate(date, -((weekday + 6) % 7));
}

function nextBucket(date: string, interval: AnalyticsInterval): string {
  if (interval === 'day') return shiftDate(date, 1);
  if (interval === 'week') return shiftDate(date, 7);

  const value = new Date(toUtcDay(date));
  return fromUtcDay(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 1),
  );
}

/** Start dates of every bucket that overlaps the period, in order. */
export function bucketKeys(
  period: DatePeriod,
  interval: AnalyticsInterval,
): string[] {
  const keys: string[] = [];

  for (
    let key = bucketStart(period.from, interval);
    key <= period.to;
    key = nextBucket(key, interval)
  ) {
    keys.push(key);
  }

  return keys;
}
