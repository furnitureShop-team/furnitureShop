import { describe, expect, it } from 'vitest';
import {
  daysInRange,
  defaultInterval,
  formatBucket,
  percentChange,
  resolvePreset,
  todayInStore,
  validateRange,
} from '@/lib/analyticsPeriod';

describe('analytics periods', () => {
  it('uses the store day, not the browser day', () => {
    // 20:30 UTC on Dec 9 is already Dec 10 in Bishkek (UTC+6).
    expect(todayInStore(new Date('2026-12-09T20:30:00Z'))).toBe('2026-12-10');
    expect(todayInStore(new Date('2026-12-09T17:59:00Z'))).toBe('2026-12-09');
  });

  it('resolves presets relative to today', () => {
    const today = '2026-12-09'; // Wednesday

    expect(resolvePreset('last7', today)).toEqual({
      from: '2026-12-03',
      to: today,
    });
    expect(resolvePreset('last30', today)).toEqual({
      from: '2026-11-10',
      to: today,
    });
    expect(resolvePreset('thisWeek', today)).toEqual({
      from: '2026-12-07',
      to: today,
    });
    expect(resolvePreset('thisMonth', today)).toEqual({
      from: '2026-12-01',
      to: today,
    });
    expect(resolvePreset('lastMonth', today)).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(resolvePreset('thisYear', today)).toEqual({
      from: '2026-01-01',
      to: today,
    });
    expect(resolvePreset('lastMonth', '2027-01-15')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });

  it('validates custom ranges like the API', () => {
    expect(validateRange({ from: '2026-12-01', to: '2026-12-31' })).toBe(null);
    expect(validateRange({ from: '2026-12-01' })).toBe('missing');
    expect(validateRange({ from: '2026-12-31', to: '2026-12-01' })).toBe(
      'order',
    );
    expect(validateRange({ from: '2028-01-01', to: '2028-12-31' })).toBe(null);
    expect(validateRange({ from: '2026-01-01', to: '2027-01-02' })).toBe(
      'tooLong',
    );
    expect(daysInRange({ from: '2028-01-01', to: '2028-12-31' })).toBe(366);
  });

  it('picks the same default interval as the API', () => {
    expect(defaultInterval(30)).toBe('day');
    expect(defaultInterval(90)).toBe('week');
    expect(defaultInterval(365)).toBe('month');
  });

  it('expresses change from the previous period', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(0, 0)).toBe(0);
    expect(percentChange(10, 0)).toBe(null);
  });

  it('labels chart buckets', () => {
    expect(formatBucket('2026-12-07', 'day', 'en')).toBe('Dec 7');
    expect(formatBucket('2026-12-07', 'week', 'en')).toBe('Dec 7 – Dec 13');
    expect(formatBucket('2026-12-01', 'month', 'en')).toBe('Dec 2026');
  });
});
