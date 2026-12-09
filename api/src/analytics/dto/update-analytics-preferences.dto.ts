import { ArrayMaxSize, ArrayUnique, IsArray, IsIn } from 'class-validator';
import {
  ANALYTICS_KPI_IDS,
  ANALYTICS_WIDGET_IDS,
  type AnalyticsKpiId,
  type AnalyticsWidgetId,
} from '../analytics-preferences.js';

export class UpdateAnalyticsPreferencesDto {
  @IsArray({ message: 'kpis must be an array' })
  @ArrayUnique({ message: 'kpis must not contain duplicates' })
  @ArrayMaxSize(ANALYTICS_KPI_IDS.length)
  @IsIn(ANALYTICS_KPI_IDS, {
    each: true,
    message: `each value in kpis must be one of: ${ANALYTICS_KPI_IDS.join(', ')}`,
  })
  kpis: AnalyticsKpiId[];

  @IsArray({ message: 'widgets must be an array' })
  @ArrayUnique({ message: 'widgets must not contain duplicates' })
  @ArrayMaxSize(ANALYTICS_WIDGET_IDS.length)
  @IsIn(ANALYTICS_WIDGET_IDS, {
    each: true,
    message: `each value in widgets must be one of: ${ANALYTICS_WIDGET_IDS.join(', ')}`,
  })
  widgets: AnalyticsWidgetId[];
}
