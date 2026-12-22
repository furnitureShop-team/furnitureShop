import axiosApi from '@/axios';
import type { AnalyticsInterval, DateRange } from '@/lib/analyticsPeriod';
import type {
  AnalyticsKpiId,
  AnalyticsWidgetId,
} from '@/components/AdminAnalytics/dashboardCatalog';

export type AnalyticsOrderStatus =
  'NEW' | 'PROCESSING' | 'DELIVERED' | 'CANCELED';

export type PaymentMethod =
  'CASH_ON_DELIVERY' | 'MBANK' | 'O_DENGI' | 'ELKART' | 'BANK_TRANSFER';
export type DeliveryMethod = 'COURIER' | 'PICKUP';
export type CustomerType = 'INDIVIDUAL' | 'COMPANY';

/** Money values are decimal strings with two digits, e.g. "12500.00". */
export interface AnalyticsTotals {
  revenue: string;
  orders: number;
  deliveredOrders: number;
  canceledOrders: number;
  averageOrderValue: string;
  itemsSold: number;
  newCustomers: number;
  otherIncome: string;
  expenses: string;
  netProfit: string;
  /** Support chats started in the period. */
  supportConversations: number;
  /** Of those, chats without a manager reply. */
  supportUnanswered: number;
  /** Average time to the first manager reply, seconds; null without any. */
  supportAverageResponseSeconds: number | null;
}

export interface AnalyticsSeriesPoint {
  date: string;
  orders: number;
  deliveredOrders: number;
  revenue: string;
  newCustomers: number;
  otherIncome: string;
  expenses: string;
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

export interface AnalyticsBreakdownRow<T extends string> {
  key: T;
  orders: number;
  revenue: string;
}

export interface AnalyticsBreakdowns {
  period: DateRange;
  byCategory: {
    categoryId: string | null;
    /** null: items of deleted products */
    name: string | null;
    quantity: number;
    revenue: string;
  }[];
  byPaymentMethod: AnalyticsBreakdownRow<PaymentMethod>[];
  byDeliveryMethod: AnalyticsBreakdownRow<DeliveryMethod>[];
  byCustomerType: AnalyticsBreakdownRow<CustomerType>[];
}

export interface AnalyticsLowStock {
  threshold: number;
  total: number;
  items: { id: string; name: string; slug: string; stock: number }[];
}

export interface AnalyticsPreferences {
  kpis: AnalyticsKpiId[];
  widgets: AnalyticsWidgetId[];
}

export type FinanceEntryType = 'INCOME' | 'EXPENSE';

export interface FinanceEntry {
  id: string;
  type: FinanceEntryType;
  amount: string;
  description: string;
  /** Store day, YYYY-MM-DD */
  occurredOn: string;
  createdAt: string;
  createdBy: {
    id: string;
    username: string;
    displayName: string | null;
  } | null;
}

export interface FinanceEntryInput {
  type: FinanceEntryType;
  amount: string;
  description: string;
  occurredOn: string;
}

export interface FinanceEntriesPage {
  data: FinanceEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  totals: { income: string; expenses: string; balance: string };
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

export const getAnalyticsBreakdowns = async (
  params: DateRange & { locale: string },
  signal?: AbortSignal,
) => {
  const response = await axiosApi.get<AnalyticsBreakdowns>(
    '/analytics/breakdowns',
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

export const getAnalyticsPreferences = async (signal?: AbortSignal) => {
  const response = await axiosApi.get<
    AnalyticsPreferences & { isDefault: boolean }
  >('/analytics/preferences', { signal });

  return response.data;
};

export const saveAnalyticsPreferences = async (
  preferences: AnalyticsPreferences,
) => {
  const response = await axiosApi.put<
    AnalyticsPreferences & { isDefault: boolean }
  >('/analytics/preferences', preferences);

  return response.data;
};

export const resetAnalyticsPreferences = async () => {
  const response = await axiosApi.delete<
    AnalyticsPreferences & { isDefault: boolean }
  >('/analytics/preferences');

  return response.data;
};

export const getFinanceEntries = async (
  params: Partial<DateRange> & {
    type?: FinanceEntryType;
    page?: number;
    limit?: number;
  },
  signal?: AbortSignal,
) => {
  const response = await axiosApi.get<FinanceEntriesPage>('/finance/entries', {
    params,
    signal,
  });

  return response.data;
};

/** Every entry of the period (for reports), page by page. */
export const getAllFinanceEntries = async (range: DateRange) => {
  const entries: FinanceEntry[] = [];
  let page = 1;
  let first: FinanceEntriesPage | undefined;

  // Stops at 2000 entries to keep the report readable.
  while (page <= 20) {
    const result = await getFinanceEntries({ ...range, page, limit: 100 });
    first ??= result;
    entries.push(...result.data);
    if (page >= result.totalPages) break;
    page += 1;
  }

  return {
    entries,
    totals: first?.totals ?? {
      income: '0.00',
      expenses: '0.00',
      balance: '0.00',
    },
  };
};

export const createFinanceEntry = async (input: FinanceEntryInput) => {
  const response = await axiosApi.post<FinanceEntry>('/finance/entries', input);

  return response.data;
};

export const updateFinanceEntry = async (
  id: string,
  input: Partial<FinanceEntryInput>,
) => {
  const response = await axiosApi.patch<FinanceEntry>(
    `/finance/entries/${id}`,
    input,
  );

  return response.data;
};

export const deleteFinanceEntry = async (id: string) => {
  await axiosApi.delete(`/finance/entries/${id}`);
};
