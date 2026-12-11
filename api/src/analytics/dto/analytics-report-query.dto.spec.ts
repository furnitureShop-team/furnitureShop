import 'reflect-metadata';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import {
  AnalyticsLowStockQueryDto,
  AnalyticsPeriodQueryDto,
  AnalyticsTopProductsQueryDto,
} from './analytics-report-query.dto.js';

const errorsFor = async <T extends object>(
  dtoClass: ClassConstructor<T>,
  query: Record<string, unknown>,
) => {
  const dto = plainToInstance(dtoClass, query);
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return Object.fromEntries(
    errors.map((error) => [
      error.property,
      Object.values(error.constraints ?? {}),
    ]),
  );
};

describe('Analytics query DTOs', () => {
  it('accepts a period with an optional interval', async () => {
    await expect(
      errorsFor(AnalyticsPeriodQueryDto, {
        from: '2026-12-01',
        to: '2026-12-31',
        interval: 'week',
      }),
    ).resolves.toEqual({});
  });

  it('requires both dates in YYYY-MM-DD format', async () => {
    const errors = await errorsFor(AnalyticsPeriodQueryDto, {
      from: '01.12.2026',
    });

    expect(errors.from).toContain('from must be a date in YYYY-MM-DD format');
    expect(errors.to).toContain('to must be a date in YYYY-MM-DD format');
  });

  it('rejects dates that do not exist and unknown intervals', async () => {
    const errors = await errorsFor(AnalyticsPeriodQueryDto, {
      from: '2026-02-30',
      to: '2026-03-01',
      interval: 'hour',
    });

    expect(errors.from).toContain('from must be a valid date');
    expect(errors.interval).toEqual([
      'interval must be one of: day, week, month',
    ]);
  });

  it('accepts a locale for top products', async () => {
    await expect(
      errorsFor(AnalyticsTopProductsQueryDto, {
        from: '2026-12-01',
        to: '2026-12-31',
        locale: 'ky',
      }),
    ).resolves.toEqual({});

    const errors = await errorsFor(AnalyticsTopProductsQueryDto, {
      from: '2026-12-01',
      to: '2026-12-31',
      locale: 'de',
    });
    expect(errors.locale).toEqual(['locale must be one of: ru, ky, en']);
  });

  it('accepts a stock threshold from 0 to 1000', async () => {
    await expect(
      errorsFor(AnalyticsLowStockQueryDto, { threshold: '3', locale: 'en' }),
    ).resolves.toEqual({});

    expect(
      (await errorsFor(AnalyticsLowStockQueryDto, { threshold: '-1' }))
        .threshold,
    ).toEqual(['threshold must be at least 0']);
    expect(
      (await errorsFor(AnalyticsLowStockQueryDto, { threshold: '1.5' }))
        .threshold,
    ).toEqual(['threshold must be an integer']);
  });
});
