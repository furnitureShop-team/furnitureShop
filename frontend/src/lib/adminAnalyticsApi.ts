import axiosApi from '@/axios';
import type { AnalyticsInterval, DateRange } from '@/lib/analyticsPeriod';

export type AnalyticsOrderStatus =
  'NEW' | 'PROCESSING' | 'DELIVERED' | 'CANCELED';

/** Money values are decimal strings with two digits, e.g. "12500.00". */
export interface AnalyticsTotals {
  revenue: string;
  orders: number;
  deliveredOrders: number;
  canceledOrders: number;
  averageOrderValue: string;
  itemsSold: number;
  newCustomers: number;
}

export interface AnalyticsSeriesPoint {
  date: string;
  orders: number;
  deliveredOrders: number;
  revenue: string;
  newCustomers: number;
}

export interface AnalyticsOverview {
  period: DateRange & {
    days: number;
    interval: AnalyticsInterval;
    timeZone: string;
  };
  previousPeriod: DateRange;
  currency: string;
  totals: { current: AnalyticsTotals; previous: AnalyticsTotals };
  series: AnalyticsSeriesPoint[];
  ordersByStatus: { status: AnalyticsOrderStatus; count: number }[];
}

export interface AnalyticsTopProduct {
  productId: string | null;
  name: string;
  slug: string;
  quantity: number;
  revenue: string;
}

export interface AnalyticsTopProducts {
  period: DateRange;
  byRevenue: AnalyticsTopProduct[];
  byQuantity: AnalyticsTopProduct[];
}

export interface AnalyticsLowStock {
  threshold: number;
  total: number;
  items: { id: string; name: string; slug: string; stock: number }[];
}

export const getAnalyticsOverview = async (
  params: DateRange & { interval?: AnalyticsInterval },
  signal?: AbortSignal,
) => {
  const response = await axiosApi.get<AnalyticsOverview>(
    '/analytics/overview',
    { params, signal },
  );

  return response.data;
};

export const getAnalyticsTopProducts = async (
  params: DateRange & { locale: string },
  signal?: AbortSignal,
) => {
  const response = await axiosApi.get<AnalyticsTopProducts>(
    '/analytics/top-products',
    { params, signal },
  );

  return response.data;
};

export const getAnalyticsLowStock = async (
  params: { locale: string; threshold?: number },
  signal?: AbortSignal,
) => {
  const response = await axiosApi.get<AnalyticsLowStock>(
    '/analytics/low-stock',
    { params, signal },
  );

  return response.data;
};
