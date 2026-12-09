import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsService } from './analytics.service.js';
import { AnalyticsReportService } from './analytics-report.service.js';
import { AnalyticsPreferencesService } from './analytics-preferences.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { ManagerAnalyticsController } from './manager-analytics.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [AnalyticsController, ManagerAnalyticsController],
  providers: [
    AnalyticsService,
    AnalyticsReportService,
    AnalyticsPreferencesService,
  ],
})
export class AnalyticsModule {}
