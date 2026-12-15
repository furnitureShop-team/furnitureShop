import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { UpdateAnalyticsPreferencesDto } from './update-analytics-preferences.dto.js';

const errorsFor = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(UpdateAnalyticsPreferencesDto, body))).map(
    (error) => error.property,
  );

describe('UpdateAnalyticsPreferencesDto', () => {
  it('accepts known metrics and widgets, also empty lists', async () => {
    await expect(
      errorsFor({ kpis: ['revenue', 'netProfit'], widgets: [] }),
    ).resolves.toEqual([]);
  });

  it('rejects unknown ids, duplicates and missing lists', async () => {
    await expect(
      errorsFor({ kpis: ['revenue', 'revenue'], widgets: ['salesChart'] }),
    ).resolves.toEqual(['kpis']);
    await expect(
      errorsFor({ kpis: ['revenue'], widgets: ['weather'] }),
    ).resolves.toEqual(['widgets']);
    await expect(errorsFor({})).resolves.toEqual(['kpis', 'widgets']);
  });
});
