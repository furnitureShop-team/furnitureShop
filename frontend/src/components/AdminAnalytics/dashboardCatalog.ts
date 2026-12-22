/**
 * Metrics and widgets an admin can put on the analytics dashboard.
 * Ids match the API (`/analytics/preferences`), which stores the choice in
 * the admin's profile.
 */
export const ANALYTICS_KPI_IDS = [
  'revenue',
  'orders',
  'averageOrderValue',
  'deliveredOrders',
  'itemsSold',
  'newCustomers',
  'canceledOrders',
  'cancellationRate',
  'deliveryRate',
  'otherIncome',
  'expenses',
  'netProfit',
  'totalIncome',
  'supportConversations',
  'supportResponseTime',
  'supportUnanswered',
] as const;

export const ANALYTICS_WIDGET_IDS = [
  'salesChart',
  'financeChart',
  'statusChart',
  'topProducts',
  'categoryRevenue',
  'lowStock',
  'financeEntries',
  'paymentMethods',
  'deliveryMethods',
  'customerTypes',
] as const;

export type AnalyticsKpiId = (typeof ANALYTICS_KPI_IDS)[number];
export type AnalyticsWidgetId = (typeof ANALYTICS_WIDGET_IDS)[number];

export interface DashboardLayout {
  kpis: AnalyticsKpiId[];
  widgets: AnalyticsWidgetId[];
}

/** Same defaults as the API. */
export const DEFAULT_DASHBOARD: DashboardLayout = {
  kpis: [
    'revenue',
    'orders',
    'averageOrderValue',
    'netProfit',
    'newCustomers',
    'itemsSold',
  ],
  widgets: [
    'salesChart',
    'statusChart',
    'financeChart',
    'financeEntries',
    'topProducts',
    'lowStock',
    'categoryRevenue',
    'paymentMethods',
  ],
};

/** Wide widgets take two of three columns on large screens. */
export const WIDE_WIDGETS: ReadonlySet<AnalyticsWidgetId> = new Set([
  'salesChart',
  'financeChart',
  'topProducts',
  'financeEntries',
]);

export const BREAKDOWN_WIDGETS: ReadonlySet<AnalyticsWidgetId> = new Set([
  'categoryRevenue',
  'paymentMethods',
  'deliveryMethods',
  'customerTypes',
]);
