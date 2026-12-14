import { describe, expect, it } from 'vitest';
import {
  bucketKeys,
  bucketStart,
  daysInPeriod,
  defaultInterval,
  previousPeriod,
  shiftDate,
} from './analytics-period.js';

describe('analytics periods', () => {
  it('counts both ends of the period', () => {
    expect(daysInPeriod({ from: '2026-12-01', to: '2026-12-01' })).toBe(1);
    expect(daysInPeriod({ from: '2026-12-01', to: '2026-12-31' })).toBe(31);
    expect(daysInPeriod({ from: '2028-01-01', to: '2028-12-31' })).toBe(366);
  });

  it('takes the previous period of the same length', () => {
    expect(previousPeriod({ from: '2026-12-01', to: '2026-12-31' })).toEqual({
      from: '2026-10-31',
      to: '2026-11-30',
    });
    expect(previousPeriod({ from: '2026-03-01', to: '2026-03-07' })).toEqual({
      from: '2026-02-22',
      to: '2026-02-28',
    });
  });

  it('shifts across month and year boundaries', () => {
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDate('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('picks a readable interval for the period length', () => {
    expect(defaultInterval(7)).toBe('day');
    expect(defaultInterval(31)).toBe('day');
    expect(defaultInterval(90)).toBe('week');
    expect(defaultInterval(366)).toBe('month');
  });

  it('starts weeks on Monday and months on the first day', () => {
    expect(bucketStart('2026-12-09', 'week')).toBe('2026-12-07');
    expect(bucketStart('2026-12-07', 'week')).toBe('2026-12-07');
    expect(bucketStart('2026-12-06', 'week')).toBe('2026-11-30');
    expect(bucketStart('2026-12-09', 'month')).toBe('2026-12-01');
    expect(bucketStart('2026-12-09', 'day')).toBe('2026-12-09');
  });

  it('lists every bucket that overlaps the period', () => {
    expect(bucketKeys({ from: '2026-12-30', to: '2027-01-02' }, 'day')).toEqual(
      ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'],
    );
    expect(
      bucketKeys({ from: '2026-12-02', to: '2026-12-15' }, 'week'),
    ).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(
      bucketKeys({ from: '2026-11-15', to: '2027-02-01' }, 'month'),
    ).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01']);
  });
});
