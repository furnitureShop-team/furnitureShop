import type {
  AnalyticsSeriesPoint,
  AnalyticsTotals,
} from '@/lib/adminAnalyticsApi';
import { chartTheme } from './chartTheme';
import type { AnalyticsKpiId } from './dashboardCatalog';

export interface KpiDefinition {
  id: AnalyticsKpiId;
  /** duration: seconds; 0 means "no data" and is shown as a dash. */
  kind: 'money' | 'number' | 'percent' | 'duration';
  color: string;
  /** false: growth is bad (expenses, cancellations), shown in red. */
  goodWhenUp: boolean;
  value: (totals: AnalyticsTotals) => number;
  spark?: (point: AnalyticsSeriesPoint) => number;
}

const share = (part: number, whole: number) =>
  whole > 0 ? (part / whole) * 100 : 0;

const money = (value: string) => Number(value);

export const KPI_DEFINITIONS: Record<AnalyticsKpiId, KpiDefinition> = {
  revenue: {
    id: 'revenue',
    kind: 'money',
    color: chartTheme.revenue,
    goodWhenUp: true,
    value: (t) => money(t.revenue),
    spark: (p) => money(p.revenue),
  },
  orders: {
    id: 'orders',
    kind: 'number',
    color: chartTheme.orders,
    goodWhenUp: true,
    value: (t) => t.orders,
    spark: (p) => p.orders,
  },
  averageOrderValue: {
    id: 'averageOrderValue',
    kind: 'money',
    color: chartTheme.revenue,
    goodWhenUp: true,
    value: (t) => money(t.averageOrderValue),
  },
  deliveredOrders: {
    id: 'deliveredOrders',
    kind: 'number',
    color: chartTheme.delivered,
    goodWhenUp: true,
    value: (t) => t.deliveredOrders,
    spark: (p) => p.deliveredOrders,
  },
  itemsSold: {
    id: 'itemsSold',
    kind: 'number',
    color: chartTheme.delivered,
    goodWhenUp: true,
    value: (t) => t.itemsSold,
  },
  newCustomers: {
    id: 'newCustomers',
    kind: 'number',
    color: chartTheme.customers,
    goodWhenUp: true,
    value: (t) => t.newCustomers,
    spark: (p) => p.newCustomers,
  },
  canceledOrders: {
    id: 'canceledOrders',
    kind: 'number',
    color: chartTheme.expenses,
    goodWhenUp: false,
    value: (t) => t.canceledOrders,
  },
  cancellationRate: {
    id: 'cancellationRate',
    kind: 'percent',
    color: chartTheme.expenses,
    goodWhenUp: false,
    value: (t) => share(t.canceledOrders, t.orders),
  },
  deliveryRate: {
    id: 'deliveryRate',
    kind: 'percent',
    color: chartTheme.delivered,
    goodWhenUp: true,
    value: (t) => share(t.deliveredOrders, t.orders),
  },
  otherIncome: {
    id: 'otherIncome',
    kind: 'money',
    color: chartTheme.income,
    goodWhenUp: true,
    value: (t) => money(t.otherIncome),
    spark: (p) => money(p.otherIncome),
  },
  expenses: {
    id: 'expenses',
    kind: 'money',
    color: chartTheme.expenses,
    goodWhenUp: false,
    value: (t) => money(t.expenses),
    spark: (p) => money(p.expenses),
  },
  netProfit: {
    id: 'netProfit',
    kind: 'money',
    color: chartTheme.profit,
    goodWhenUp: true,
    value: (t) => money(t.netProfit),
    spark: (p) => money(p.revenue) + money(p.otherIncome) - money(p.expenses),
  },
  totalIncome: {
    id: 'totalIncome',
    kind: 'money',
    color: chartTheme.income,
    goodWhenUp: true,
    value: (t) => money(t.revenue) + money(t.otherIncome),
    spark: (p) => money(p.revenue) + money(p.otherIncome),
  },
  supportConversations: {
    id: 'supportConversations',
    kind: 'number',
    color: chartTheme.customers,
    goodWhenUp: true,
    value: (t) => t.supportConversations ?? 0,
  },
  supportResponseTime: {
    id: 'supportResponseTime',
    kind: 'duration',
    color: chartTheme.orders,
    goodWhenUp: false,
    value: (t) => t.supportAverageResponseSeconds ?? 0,
  },
  supportUnanswered: {
    id: 'supportUnanswered',
    kind: 'number',
    color: chartTheme.expenses,
    goodWhenUp: false,
    value: (t) => t.supportUnanswered ?? 0,
  },
};
