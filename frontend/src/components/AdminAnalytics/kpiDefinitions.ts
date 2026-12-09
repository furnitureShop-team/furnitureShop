import type {
  AnalyticsSeriesPoint,
  AnalyticsTotals,
} from '@/lib/adminAnalyticsApi';
import { chartTheme } from './chartTheme';

type KpiKey = keyof AnalyticsTotals;

export interface KpiDefinition {
  key: Exclude<KpiKey, 'canceledOrders'>;
  kind: 'money' | 'number';
  color: string;
  spark?: (point: AnalyticsSeriesPoint) => number;
}

export const KPI_DEFINITIONS: KpiDefinition[] = [
  {
    key: 'revenue',
    kind: 'money',
    color: chartTheme.revenue,
    spark: (point) => Number(point.revenue),
  },
  {
    key: 'orders',
    kind: 'number',
    color: chartTheme.orders,
    spark: (point) => point.orders,
  },
  { key: 'averageOrderValue', kind: 'money', color: chartTheme.revenue },
  {
    key: 'deliveredOrders',
    kind: 'number',
    color: chartTheme.delivered,
    spark: (point) => point.deliveredOrders,
  },
  { key: 'itemsSold', kind: 'number', color: chartTheme.delivered },
  {
    key: 'newCustomers',
    kind: 'number',
    color: chartTheme.customers,
    spark: (point) => point.newCustomers,
  },
];
