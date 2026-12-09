import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AnalyticsService } from './analytics.service.js';
import { AnalyticsReportService } from './analytics-report.service.js';
import {
  AnalyticsLowStockQueryDto,
  AnalyticsPeriodQueryDto,
  AnalyticsTopProductsQueryDto,
} from './dto/analytics-report-query.dto.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { Roles } from '../common/decorators/roles.decorator.js';

@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly analyticsReportService: AnalyticsReportService,
  ) {}

  @Get('summary')
  getSummary() {
    return this.analyticsService.getSummary();
  }

  /** GET /analytics/overview?from=YYYY-MM-DD&to=YYYY-MM-DD[&interval=day|week|month] */
  @Get('overview')
  getOverview(@Query() query: AnalyticsPeriodQueryDto) {
    return this.analyticsReportService.getOverview(query);
  }

  /** GET /analytics/top-products?from=YYYY-MM-DD&to=YYYY-MM-DD[&locale=ru|ky|en] */
  @Get('top-products')
  getTopProducts(@Query() query: AnalyticsTopProductsQueryDto) {
    return this.analyticsReportService.getTopProducts(query);
  }

  /** GET /analytics/low-stock[?threshold=5&locale=ru|ky|en] */
  @Get('low-stock')
  getLowStock(@Query() query: AnalyticsLowStockQueryDto) {
    return this.analyticsReportService.getLowStock(query);
  }
}
