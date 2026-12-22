/**
 * What an admin can show on the analytics dashboard. The ids are shared with
 * the frontend; unknown ids from older clients are dropped on save and read.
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

export interface AnalyticsPreferences {
  /** Visible metric cards, in display order. */
  kpis: AnalyticsKpiId[];
  /** Visible widgets, in display order. */
  widgets: AnalyticsWidgetId[];
}

export const DEFAULT_ANALYTICS_PREFERENCES: AnalyticsPreferences = {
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

function pick<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(value)) return [];
  const result: T[] = [];
  for (const item of value) {
    if (allowed.includes(item as T) && !result.includes(item as T)) {
      result.push(item as T);
    }
  }
  return result;
}

/** Stored JSON -> preferences; falls back to the defaults when missing or broken. */
export function normalizeAnalyticsPreferences(
  value: unknown,
): AnalyticsPreferences | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const stored = value as Record<string, unknown>;
  if (!Array.isArray(stored.kpis) || !Array.isArray(stored.widgets)) {
    return null;
  }
  return {
    kpis: pick(stored.kpis, ANALYTICS_KPI_IDS),
    widgets: pick(stored.widgets, ANALYTICS_WIDGET_IDS),
  };
}
