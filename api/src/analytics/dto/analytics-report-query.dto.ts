import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  supportedLocales,
  type SupportedLocale,
} from '../../common/utils/localized-catalog-text.js';
import {
  analyticsIntervals,
  type AnalyticsInterval,
} from '../analytics-period.js';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** from/to are calendar days in the store time zone, both included. */
export class AnalyticsPeriodQueryDto {
  @Matches(DATE_ONLY, { message: 'from must be a date in YYYY-MM-DD format' })
  @IsDateString({ strict: true }, { message: 'from must be a valid date' })
  from: string;

  @Matches(DATE_ONLY, { message: 'to must be a date in YYYY-MM-DD format' })
  @IsDateString({ strict: true }, { message: 'to must be a valid date' })
  to: string;

  @IsOptional()
  @IsIn(analyticsIntervals, {
    message: 'interval must be one of: day, week, month',
  })
  interval?: AnalyticsInterval;
}

export class AnalyticsTopProductsQueryDto {
  @Matches(DATE_ONLY, { message: 'from must be a date in YYYY-MM-DD format' })
  @IsDateString({ strict: true }, { message: 'from must be a valid date' })
  from: string;

  @Matches(DATE_ONLY, { message: 'to must be a date in YYYY-MM-DD format' })
  @IsDateString({ strict: true }, { message: 'to must be a valid date' })
  to: string;

  @IsOptional()
  @IsIn(supportedLocales, { message: 'locale must be one of: ru, ky, en' })
  locale?: SupportedLocale;
}

export class AnalyticsLowStockQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'threshold must be an integer' })
  @Min(0, { message: 'threshold must be at least 0' })
  @Max(1000, { message: 'threshold must not exceed 1000' })
  threshold?: number;

  @IsOptional()
  @IsIn(supportedLocales, { message: 'locale must be one of: ru, ky, en' })
  locale?: SupportedLocale;
}

export class AnalyticsBreakdownsQueryDto extends AnalyticsTopProductsQueryDto {}
