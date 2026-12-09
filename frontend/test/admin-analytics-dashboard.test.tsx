import type { AnchorHTMLAttributes } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import AnalyticsDashboard from '@/components/AdminAnalytics/AnalyticsDashboard';
import {
  getAnalyticsLowStock,
  getAnalyticsOverview,
  getAnalyticsTopProducts,
  type AnalyticsLowStock,
  type AnalyticsOverview,
  type AnalyticsTopProducts,
} from '@/lib/adminAnalyticsApi';
import {
  downloadBlob,
  renderReportPdf,
} from '@/components/AdminAnalytics/pdf/renderReport';
import enMessages from '../src/messages/en.json';

vi.mock('@/lib/adminAnalyticsApi', () => ({
  getAnalyticsOverview: vi.fn(),
  getAnalyticsTopProducts: vi.fn(),
  getAnalyticsLowStock: vi.fn(),
}));

vi.mock('@/components/AdminAnalytics/pdf/renderReport', () => ({
  renderReportPdf: vi.fn(),
  downloadBlob: vi.fn(),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props} />
  ),
}));

const labels = enMessages.AdminAnalytics;

const totals = (revenue: string, orders: number) => ({
  revenue,
  orders,
  deliveredOrders: 2,
  canceledOrders: 0,
  averageOrderValue: '6250.00',
  itemsSold: 3,
  newCustomers: 1,
});

const overview: AnalyticsOverview = {
  period: {
    from: '2026-11-10',
    to: '2026-12-09',
    days: 30,
    interval: 'day',
    timeZone: 'Asia/Bishkek',
  },
  previousPeriod: { from: '2026-10-11', to: '2026-11-09' },
  currency: 'KGS',
  totals: {
    current: totals('12500.00', 4),
    previous: totals('10000.00', 4),
  },
  series: [
    {
      date: '2026-12-08',
      orders: 1,
      deliveredOrders: 1,
      revenue: '2500.00',
      newCustomers: 0,
    },
    {
      date: '2026-12-09',
      orders: 3,
      deliveredOrders: 1,
      revenue: '10000.00',
      newCustomers: 1,
    },
  ],
  ordersByStatus: [
    { status: 'NEW', count: 1 },
    { status: 'PROCESSING', count: 1 },
    { status: 'DELIVERED', count: 2 },
    { status: 'CANCELED', count: 0 },
  ],
};

const topProducts: AnalyticsTopProducts = {
  period: { from: '2026-11-10', to: '2026-12-09' },
  byRevenue: [
    {
      productId: 'sofa',
      name: 'Corner sofa',
      slug: 'sofa',
      quantity: 1,
      revenue: '10000.00',
    },
    {
      productId: null,
      name: 'Old lamp',
      slug: 'old-lamp',
      quantity: 2,
      revenue: '2500.00',
    },
  ],
  byQuantity: [
    {
      productId: null,
      name: 'Old lamp',
      slug: 'old-lamp',
      quantity: 2,
      revenue: '2500.00',
    },
    {
      productId: 'sofa',
      name: 'Corner sofa',
      slug: 'sofa',
      quantity: 1,
      revenue: '10000.00',
    },
  ],
};

const lowStock: AnalyticsLowStock = {
  threshold: 5,
  total: 3,
  items: [
    { id: 'chair', name: 'Oak chair', slug: 'oak-chair', stock: 0 },
    { id: 'table', name: 'Glass table', slug: 'glass-table', stock: 2 },
  ],
};

function renderDashboard() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <AnalyticsDashboard />
    </NextIntlClientProvider>,
  );
}

beforeAll(() => {
  // Recharts measures its container.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.resetAllMocks();
  // 2026-12-09 20:00 in Bishkek
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-09T14:00:00Z'));

  vi.mocked(getAnalyticsOverview).mockResolvedValue(overview);
  vi.mocked(getAnalyticsTopProducts).mockResolvedValue(topProducts);
  vi.mocked(getAnalyticsLowStock).mockResolvedValue(lowStock);
  vi.mocked(renderReportPdf).mockResolvedValue(new Blob(['%PDF']));
});

describe('admin analytics dashboard', () => {
  it('loads the last 30 store days and compares with the previous period', async () => {
    renderDashboard();

    const revenueCard = (
      await screen.findByRole('heading', { level: 3, name: labels.kpi.revenue })
    ).closest('article')!;
    expect(revenueCard.textContent).toContain('12,500 KGS');
    expect(revenueCard.textContent).toContain('Previous period: 10,000 KGS');
    expect(
      within(revenueCard as HTMLElement).getByText(
        'Up 25% from the previous period',
      ),
    ).toBeTruthy();

    expect(getAnalyticsOverview).toHaveBeenCalledWith(
      { from: '2026-11-10', to: '2026-12-09' },
      expect.any(AbortSignal),
    );
    expect(getAnalyticsTopProducts).toHaveBeenCalledWith(
      { from: '2026-11-10', to: '2026-12-09', locale: 'en' },
      expect.any(AbortSignal),
    );
    expect(getAnalyticsLowStock).toHaveBeenCalledWith(
      { locale: 'en', threshold: 5 },
      expect.any(AbortSignal),
    );

    expect(await screen.findByText('Corner sofa')).toBeTruthy();
    expect(screen.getByText('Out of stock')).toBeTruthy();
    expect(screen.getByText('2 left')).toBeTruthy();
    expect(screen.getByText('1 more product')).toBeTruthy();
  });

  it('keeps other widgets when one section fails and retries it', async () => {
    vi.mocked(getAnalyticsTopProducts)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(topProducts);
    const user = userEvent.setup();
    renderDashboard();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(labels.states.error);
    expect(await screen.findByText('Oak chair')).toBeTruthy();
    expect(screen.getByText(labels.kpi.averageOrderValue)).toBeTruthy();

    await user.click(
      within(alert).getByRole('button', { name: labels.states.retry }),
    );

    expect(await screen.findByText('Corner sofa')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(getAnalyticsTopProducts).toHaveBeenCalledTimes(2);
    expect(getAnalyticsOverview).toHaveBeenCalledTimes(1);
  });

  it('reloads period sections when the period changes', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Corner sofa');

    await user.click(screen.getByRole('button', { name: labels.period.last7 }));

    await waitFor(() =>
      expect(getAnalyticsOverview).toHaveBeenLastCalledWith(
        { from: '2026-12-03', to: '2026-12-09' },
        expect.any(AbortSignal),
      ),
    );
    expect(getAnalyticsTopProducts).toHaveBeenLastCalledWith(
      { from: '2026-12-03', to: '2026-12-09', locale: 'en' },
      expect.any(AbortSignal),
    );
    // Stock does not depend on the period.
    expect(getAnalyticsLowStock).toHaveBeenCalledTimes(1);
  });

  it('validates a custom period before loading it', async () => {
    const user = userEvent.setup();
    const { container } = renderDashboard();
    await screen.findByText('Corner sofa');

    await user.click(
      screen.getByRole('button', { name: labels.period.custom }),
    );
    const [from, to] =
      container.querySelectorAll<HTMLInputElement>('input[type="date"]');
    await user.clear(from);
    await user.type(from, '2026-12-05');
    await user.clear(to);
    await user.type(to, '2026-12-01');
    await user.click(screen.getByRole('button', { name: labels.period.apply }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      labels.period.errorOrder,
    );
    expect(getAnalyticsOverview).toHaveBeenCalledTimes(1);

    await user.clear(to);
    await user.type(to, '2026-12-08');
    await user.click(screen.getByRole('button', { name: labels.period.apply }));

    await waitFor(() =>
      expect(getAnalyticsOverview).toHaveBeenLastCalledWith(
        { from: '2026-12-05', to: '2026-12-08' },
        expect.any(AbortSignal),
      ),
    );
  });

  it('downloads a PDF report built from the loaded data', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Corner sofa');
    await screen.findByText('Oak chair');

    await user.click(screen.getByRole('button', { name: labels.pdf.export }));

    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce());
    const model = vi.mocked(renderReportPdf).mock.calls[0][0];
    expect(model.fileName).toBe('analytics-report_2026-11-10_2026-12-09.pdf');
    expect(model.kpis.rows[0]).toEqual({
      label: labels.kpi.revenue,
      current: '12,500 KGS',
      previous: '10,000 KGS',
      change: '+25%',
      trend: 'up',
    });
    expect(model.topProducts.rows[0]).toEqual([
      '1',
      'Corner sofa',
      '1',
      '10,000 KGS',
    ]);
    expect(model.lowStock.rows).toEqual([
      ['Oak chair', '0'],
      ['Glass table', '2'],
    ]);
    expect(model.pageLabel).toBe('Page {page} of {total}');
    expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe(model.fileName);
  });
});
