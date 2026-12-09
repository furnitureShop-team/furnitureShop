import type {
  AnalyticsOrderStatus,
  CustomerType,
  DeliveryMethod,
  PaymentMethod,
} from '@/lib/adminAnalyticsApi';

// SVG attributes do not read CSS variables, so the admin dark palette is
// repeated here. Colors keep at least 3:1 contrast on the dark surface.
export const chartTheme = {
  grid: '#363833',
  axis: '#a4a89f',
  cursor: 'rgba(245, 242, 232, 0.06)',
  surface: '#20211f',
  revenue: '#f0b429',
  orders: '#60a5fa',
  delivered: '#34d399',
  customers: '#a78bfa',
  income: '#34d399',
  expenses: '#f87171',
  profit: '#f0b429',
} as const;

export const statusColors: Record<AnalyticsOrderStatus, string> = {
  NEW: '#60a5fa',
  PROCESSING: '#fbbf24',
  DELIVERED: '#34d399',
  CANCELED: '#f87171',
};

/** Distinct colors for category and method breakdowns, in order. */
export const seriesPalette = [
  '#f0b429',
  '#60a5fa',
  '#34d399',
  '#a78bfa',
  '#f472b6',
  '#fb923c',
  '#2dd4bf',
  '#facc15',
  '#94a3b8',
  '#c084fc',
];

export const paymentColors: Record<PaymentMethod, string> = {
  CASH_ON_DELIVERY: '#f0b429',
  MBANK: '#34d399',
  O_DENGI: '#f472b6',
  ELKART: '#60a5fa',
  BANK_TRANSFER: '#a78bfa',
};

export const deliveryColors: Record<DeliveryMethod, string> = {
  COURIER: '#60a5fa',
  PICKUP: '#f0b429',
};

export const customerTypeColors: Record<CustomerType, string> = {
  INDIVIDUAL: '#a78bfa',
  COMPANY: '#2dd4bf',
};
