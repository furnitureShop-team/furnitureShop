import type { AnalyticsOrderStatus } from '@/lib/adminAnalyticsApi';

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
} as const;

export const statusColors: Record<AnalyticsOrderStatus, string> = {
  NEW: '#60a5fa',
  PROCESSING: '#fbbf24',
  DELIVERED: '#34d399',
  CANCELED: '#f87171',
};
