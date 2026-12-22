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
import { DEFAULT_DASHBOARD } from '@/components/AdminAnalytics/dashboardCatalog';
import {
  createFinanceEntry,
  deleteFinanceEntry,
  getAllFinanceEntries,
  getAnalyticsBreakdowns,
  getAnalyticsLowStock,
  getAnalyticsOverview,
  getAnalyticsPreferences,
  getAnalyticsTopProducts,
  getFinanceEntries,
  resetAnalyticsPreferences,
  saveAnalyticsPreferences,
  type AnalyticsBreakdowns,
  type AnalyticsLowStock,
  type AnalyticsOverview,
  type AnalyticsTopProducts,
  type FinanceEntriesPage,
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
  getAnalyticsBreakdowns: vi.fn(),
  getAnalyticsPreferences: vi.fn(),
  saveAnalyticsPreferences: vi.fn(),
  resetAnalyticsPreferences: vi.fn(),
  getFinanceEntries: vi.fn(),
  getAllFinanceEntries: vi.fn(),
  createFinanceEntry: vi.fn(),
  updateFinanceEntry: vi.fn(),
  deleteFinanceEntry: vi.fn(),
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

const totals = (revenue: string, orders: number, netProfit: string) => ({
  revenue,
  orders,
  deliveredOrders: 2,
  canceledOrders: 1,
  averageOrderValue: '6250.00',
  itemsSold: 3,
  newCustomers: 1,
  otherIncome: '1000.00',
  expenses: '3500.00',
  netProfit,
  supportConversations: 4,
  supportUnanswered: 1,
  supportAverageResponseSeconds: 750,
});

const point = (date: string, revenue: string, orders: number) => ({
  date,
  orders,
  deliveredOrders: 1,
  revenue,
  newCustomers: orders > 1 ? 1 : 0,
  otherIncome: '0.00',
  expenses: '0.00',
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
    current: totals('12500.00', 4, '10000.00'),
    previous: totals('10000.00', 4, '7500.00'),
  },
  series: [
    point('2026-12-08', '2500.00', 1),
    point('2026-12-09', '10000.00', 3),
  ],
  ordersByStatus: [
    { status: 'NEW', count: 1 },
    { status: 'PROCESSING', count: 0 },
    { status: 'DELIVERED', count: 2 },
    { status: 'CANCELED', count: 1 },
  ],
};

const sofa = {
  productId: 'sofa',
  name: 'Corner sofa',
  slug: 'sofa',
  quantity: 1,
  revenue: '10000.00',
};
const lamp = {
  productId: null,
  name: 'Old lamp',
  slug: 'old-lamp',
  quantity: 2,
  revenue: '2500.00',
};
const topProducts: AnalyticsTopProducts = {
  period: { from: '2026-11-10', to: '2026-12-09' },
  byRevenue: [sofa, lamp],
  byQuantity: [lamp, sofa],
};

const lowStock: AnalyticsLowStock = {
  threshold: 5,
  total: 3,
  items: [
    { id: 'chair', name: 'Oak chair', slug: 'oak-chair', stock: 0 },
    { id: 'table', name: 'Glass table', slug: 'glass-table', stock: 2 },
  ],
};

const breakdowns: AnalyticsBreakdowns = {
  period: { from: '2026-11-10', to: '2026-12-09' },
  byCategory: [
    { categoryId: 'sofas', name: 'Sofas', quantity: 1, revenue: '10000.00' },
    { categoryId: null, name: null, quantity: 2, revenue: '2500.00' },
  ],
  byPaymentMethod: [
    { key: 'CASH_ON_DELIVERY', orders: 3, revenue: '12500.00' },
    { key: 'MBANK', orders: 1, revenue: '0.00' },
    { key: 'O_DENGI', orders: 0, revenue: '0.00' },
    { key: 'ELKART', orders: 0, revenue: '0.00' },
    { key: 'BANK_TRANSFER', orders: 0, revenue: '0.00' },
  ],
  byDeliveryMethod: [
    { key: 'COURIER', orders: 4, revenue: '12500.00' },
    { key: 'PICKUP', orders: 0, revenue: '0.00' },
  ],
  byCustomerType: [
    { key: 'INDIVIDUAL', orders: 4, revenue: '12500.00' },
    { key: 'COMPANY', orders: 0, revenue: '0.00' },
  ],
};

const rent = {
  id: 'entry-1',
  type: 'EXPENSE' as const,
  amount: '3500.00',
  description: 'Warehouse rent',
  occurredOn: '2026-12-01',
  createdAt: '2026-12-01T10:00:00.000Z',
  createdBy: { id: 'admin', username: 'admin', displayName: 'Ruslan' },
};
const financePage: FinanceEntriesPage = {
  data: [rent],
  total: 1,
  page: 1,
  limit: 10,
  totalPages: 1,
  totals: { income: '1000.00', expenses: '3500.00', balance: '-2500.00' },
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

  vi.mocked(getAnalyticsPreferences).mockResolvedValue({
    ...DEFAULT_DASHBOARD,
    isDefault: true,
  });
  vi.mocked(getAnalyticsOverview).mockResolvedValue(overview);
  vi.mocked(getAnalyticsTopProducts).mockResolvedValue(topProducts);
  vi.mocked(getAnalyticsLowStock).mockResolvedValue(lowStock);
  vi.mocked(getAnalyticsBreakdowns).mockResolvedValue(breakdowns);
  vi.mocked(getFinanceEntries).mockResolvedValue(financePage);
  vi.mocked(getAllFinanceEntries).mockResolvedValue({
    entries: [rent],
    totals: financePage.totals,
  });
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
    expect(await screen.findByText('Warehouse rent')).toBeTruthy();
    expect(screen.getByText(labels.breakdowns.deletedProducts)).toBeTruthy();
  });

  it('shows the metrics and widgets saved in the profile', async () => {
    vi.mocked(getAnalyticsPreferences).mockResolvedValue({
      kpis: ['expenses', 'cancellationRate'],
      widgets: ['financeEntries'],
      isDefault: false,
    });
    renderDashboard();

    const expenses = (
      await screen.findByRole('heading', {
        level: 3,
        name: labels.kpi.expenses,
      })
    ).closest('article')!;
    expect(expenses.textContent).toContain('3,500 KGS');
    const rate = screen
      .getByRole('heading', { level: 3, name: labels.kpi.cancellationRate })
      .closest('article')!;
    expect(rate.textContent).toContain('25%');
    expect(rate.textContent).toContain(labels.kpi.noChange);

    expect(
      screen.queryByRole('heading', { level: 3, name: labels.kpi.revenue }),
    ).toBeNull();
    expect(await screen.findByText('Warehouse rent')).toBeTruthy();
    expect(screen.queryByText(labels.topProducts.title)).toBeNull();
    expect(getAnalyticsTopProducts).not.toHaveBeenCalled();
    expect(getAnalyticsBreakdowns).not.toHaveBeenCalled();
  });

  it('saves a customized dashboard to the profile', async () => {
    vi.mocked(saveAnalyticsPreferences).mockImplementation(async (layout) => ({
      ...layout,
      isDefault: false,
    }));
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByRole('heading', {
      level: 3,
      name: labels.kpi.netProfit,
    });

    await user.click(
      screen.getByRole('button', { name: labels.customize.open }),
    );
    const dialog = screen.getByRole('dialog', { name: labels.customize.title });

    await user.click(
      within(dialog).getByRole('checkbox', { name: labels.kpi.netProfit }),
    );
    await user.click(
      within(dialog).getByRole('checkbox', { name: labels.kpi.expenses }),
    );
    await user.click(
      within(dialog).getByRole('button', {
        name: `Move ${labels.kpi.expenses} up`,
      }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: labels.customize.save }),
    );

    await waitFor(() =>
      expect(saveAnalyticsPreferences).toHaveBeenCalledWith({
        kpis: [
          'revenue',
          'orders',
          'averageOrderValue',
          'newCustomers',
          'expenses',
          'itemsSold',
        ],
        widgets: DEFAULT_DASHBOARD.widgets,
      }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.queryByRole('heading', { level: 3, name: labels.kpi.netProfit }),
    ).toBeNull();
    expect(
      screen.getByRole('heading', { level: 3, name: labels.kpi.expenses }),
    ).toBeTruthy();
  });

  it('resets the dashboard instead of storing the defaults', async () => {
    vi.mocked(getAnalyticsPreferences).mockResolvedValue({
      kpis: ['expenses'],
      widgets: [],
      isDefault: false,
    });
    vi.mocked(resetAnalyticsPreferences).mockResolvedValue({
      ...DEFAULT_DASHBOARD,
      isDefault: true,
    });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText(labels.customize.emptyDashboard);

    await user.click(
      screen.getAllByRole('button', { name: labels.customize.open })[0],
    );
    const dialog = screen.getByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: labels.customize.reset }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: labels.customize.save }),
    );

    await waitFor(() =>
      expect(resetAnalyticsPreferences).toHaveBeenCalledOnce(),
    );
    expect(saveAnalyticsPreferences).not.toHaveBeenCalled();
    expect(await screen.findByText('Corner sofa')).toBeTruthy();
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
    expect(getFinanceEntries).toHaveBeenLastCalledWith(
      { from: '2026-12-03', to: '2026-12-09', page: 1, limit: 10 },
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

  it('adds an expense and refreshes the totals', async () => {
    vi.mocked(createFinanceEntry).mockResolvedValue({
      ...rent,
      id: 'entry-2',
      amount: '12500.50',
      description: 'Facebook ads',
    });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Warehouse rent');

    await user.click(screen.getByRole('button', { name: labels.finance.add }));
    const dialog = screen.getByRole('dialog', {
      name: labels.finance.addTitle,
    });

    await user.click(
      within(dialog).getByRole('button', { name: labels.finance.save }),
    );
    expect(within(dialog).getByText(labels.finance.errorAmount)).toBeTruthy();
    expect(
      within(dialog).getByText(labels.finance.errorDescription),
    ).toBeTruthy();
    expect(createFinanceEntry).not.toHaveBeenCalled();

    await user.type(
      within(dialog).getByRole('textbox', { name: /Amount, KGS/ }),
      '12 500,50',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /Description/ }),
      '  Facebook ads ',
    );
    await user.click(
      within(dialog).getByRole('button', { name: labels.finance.save }),
    );

    await waitFor(() =>
      expect(createFinanceEntry).toHaveBeenCalledWith({
        type: 'EXPENSE',
        amount: '12500.50',
        occurredOn: '2026-12-09',
        description: 'Facebook ads',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(getFinanceEntries).toHaveBeenCalledTimes(2);
    expect(getAnalyticsOverview).toHaveBeenCalledTimes(2);
  });

  it('deletes an entry after confirmation', async () => {
    vi.mocked(deleteFinanceEntry).mockResolvedValue();
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Warehouse rent');

    await user.click(
      screen.getByRole('button', { name: 'Delete “Warehouse rent”' }),
    );
    const dialog = screen.getByRole('dialog', {
      name: labels.finance.deleteTitle,
    });
    expect(dialog.textContent).toContain('3,500 KGS');
    await user.click(
      within(dialog).getByRole('button', { name: labels.finance.delete }),
    );

    await waitFor(() =>
      expect(deleteFinanceEntry).toHaveBeenCalledWith('entry-1'),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(getAnalyticsOverview).toHaveBeenCalledTimes(2);
  });

  it('downloads the chosen PDF report', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Corner sofa');
    await screen.findByText('Oak chair');

    await user.click(screen.getByRole('button', { name: labels.pdf.export }));
    const dialog = screen.getByRole('dialog', { name: labels.pdf.chooseTitle });
    await user.click(
      within(dialog).getByRole('button', { name: labels.pdf.download }),
    );

    await waitFor(() => expect(downloadBlob).toHaveBeenCalledOnce());
    const sales = vi.mocked(renderReportPdf).mock.calls[0][0];
    expect(sales.type).toBe('sales');
    expect(sales.fileName).toBe('sales-report_2026-11-10_2026-12-09.pdf');
    expect(sales.title).toBe(labels.reports.sales.title);
    expect(sales.sections[0]).toMatchObject({ kind: 'kpis' });
    expect(
      sales.sections[0].kind === 'kpis' && sales.sections[0].rows[0],
    ).toEqual({
      label: labels.kpi.revenue,
      current: '12,500 KGS',
      previous: '10,000 KGS',
      change: '+25%',
      trend: 'up',
      good: true,
    });
    expect(vi.mocked(downloadBlob).mock.calls[0][1]).toBe(sales.fileName);
    // Sales reports use the data already on the page.
    expect(getAnalyticsBreakdowns).toHaveBeenCalledTimes(1);
    expect(getAllFinanceEntries).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: labels.pdf.export }));
    await user.click(
      screen.getByLabelText(new RegExp(labels.reports.finance.title)),
    );
    await user.click(screen.getByRole('button', { name: labels.pdf.download }));

    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(2));
    const finance = vi.mocked(renderReportPdf).mock.calls[1][0];
    expect(finance.fileName).toBe('finance-report_2026-11-10_2026-12-09.pdf');
    expect(getAllFinanceEntries).toHaveBeenCalledWith({
      from: '2026-11-10',
      to: '2026-12-09',
    });
    const entries = finance.sections.find(
      (section) => section.title === labels.finance.entriesTitle,
    );
    expect(entries?.kind === 'table' && entries.rows[0].cells).toEqual([
      'December 1, 2026',
      labels.finance.typeExpense,
      'Warehouse rent',
      '−3,500 KGS',
    ]);
  });
});
