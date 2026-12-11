import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  DEFAULT_ANALYTICS_PREFERENCES,
  normalizeAnalyticsPreferences,
} from './analytics-preferences.js';
import { AnalyticsPreferencesService } from './analytics-preferences.service.js';

describe('analytics preferences', () => {
  it('drops unknown and repeated ids from stored settings', () => {
    expect(
      normalizeAnalyticsPreferences({
        kpis: ['revenue', 'removedMetric', 'revenue', 'netProfit'],
        widgets: ['lowStock', 42, 'salesChart'],
      }),
    ).toEqual({
      kpis: ['revenue', 'netProfit'],
      widgets: ['lowStock', 'salesChart'],
    });
  });

  it('treats missing or broken settings as not saved', () => {
    expect(normalizeAnalyticsPreferences(null)).toBe(null);
    expect(normalizeAnalyticsPreferences('revenue')).toBe(null);
    expect(normalizeAnalyticsPreferences({ kpis: ['revenue'] })).toBe(null);
  });
});

describe('AnalyticsPreferencesService', () => {
  const prisma = {
    user: { findUnique: vi.fn(), update: vi.fn() },
  };
  const service = new AnalyticsPreferencesService(
    prisma as unknown as PrismaService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.user.update.mockResolvedValue({ id: 'admin' });
  });

  it('returns the defaults until the admin saves a dashboard', async () => {
    prisma.user.findUnique.mockResolvedValue({ analyticsPreferences: null });

    await expect(service.get('admin')).resolves.toEqual({
      ...DEFAULT_ANALYTICS_PREFERENCES,
      isDefault: true,
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 'admin' },
      select: { analyticsPreferences: true },
    });
  });

  it('returns saved settings', async () => {
    prisma.user.findUnique.mockResolvedValue({
      analyticsPreferences: { kpis: ['expenses'], widgets: [] },
    });

    await expect(service.get('admin')).resolves.toEqual({
      kpis: ['expenses'],
      widgets: [],
      isDefault: false,
    });
  });

  it('fails for an unknown user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.get('ghost')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('saves settings to the profile and resets them', async () => {
    await expect(
      service.update('admin', {
        kpis: ['netProfit', 'revenue'],
        widgets: ['financeChart'],
      }),
    ).resolves.toEqual({
      kpis: ['netProfit', 'revenue'],
      widgets: ['financeChart'],
      isDefault: false,
    });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'admin' },
      data: {
        analyticsPreferences: {
          kpis: ['netProfit', 'revenue'],
          widgets: ['financeChart'],
        },
      },
      select: { id: true },
    });

    await expect(service.reset('admin')).resolves.toMatchObject({
      isDefault: true,
    });
    expect(prisma.user.update).toHaveBeenLastCalledWith({
      where: { id: 'admin' },
      data: { analyticsPreferences: Prisma.DbNull },
      select: { id: true },
    });
  });
});
