import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import {
  DEFAULT_ANALYTICS_PREFERENCES,
  normalizeAnalyticsPreferences,
  type AnalyticsPreferences,
} from './analytics-preferences.js';
import type { UpdateAnalyticsPreferencesDto } from './dto/update-analytics-preferences.dto.js';

export type AnalyticsPreferencesResponse = AnalyticsPreferences & {
  isDefault: boolean;
};

/** Dashboard settings are kept in the admin's own profile (User.analyticsPreferences). */
@Injectable()
export class AnalyticsPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<AnalyticsPreferencesResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { analyticsPreferences: true },
    });
    if (!user) throw new ResourceNotFoundException('User', userId);

    const stored = normalizeAnalyticsPreferences(user.analyticsPreferences);
    return stored
      ? { ...stored, isDefault: false }
      : { ...DEFAULT_ANALYTICS_PREFERENCES, isDefault: true };
  }

  async update(
    userId: string,
    dto: UpdateAnalyticsPreferencesDto,
  ): Promise<AnalyticsPreferencesResponse> {
    const preferences: AnalyticsPreferences = {
      kpis: dto.kpis,
      widgets: dto.widgets,
    };

    await this.prisma.user.update({
      where: { id: userId },
      data: { analyticsPreferences: { ...preferences } },
      select: { id: true },
    });

    return { ...preferences, isDefault: false };
  }

  /** Back to the default dashboard. */
  async reset(userId: string): Promise<AnalyticsPreferencesResponse> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { analyticsPreferences: Prisma.DbNull },
      select: { id: true },
    });
    return { ...DEFAULT_ANALYTICS_PREFERENCES, isDefault: true };
  }
}
