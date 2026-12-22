import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';
import {
  REPORT_TYPES,
  buildReportModel,
  type ReportSection,
} from '@/components/AdminAnalytics/pdf/reportModel';
import type { AnalyticsOverview } from '@/lib/adminAnalyticsApi';
import enMessages from '../src/messages/en.json';

const t = createTranslator({
  locale: 'en',
  messages: enMessages,
  namespace: 'AdminAnalytics',
}) as unknown as (
  key: string,
  values?: Record<string, string | number>,
) => string;

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const format = {
  locale: 'en',
  money: (value: string | number) => `${number.format(Number(value))} KGS`,
  number: (value: number) => number.format(value),
  percent: (value: number) =>
    `${new Intl.NumberFormat('en', { maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(value)}%`,
  share: (value: number) => `${value}%`,
  duration: (value: number) => (value > 0 ? `${value}s` : '—'),
};

const totals = {
  revenue: '10000.00',
  orders: 4,
  deliveredOrders: 2,
  canceledOrders: 1,
  averageOrderValue: '5000.00',
  itemsSold: 3,
  newCustomers: 1,
  otherIncome: '2000.00',
  expenses: '5000.00',
  netProfit: '7000.00',
  supportConversations: 3,
  supportUnanswered: 0,
  supportAverageResponseSeconds: 90,
};

const overview: AnalyticsOverview = {
  period: {
    from: '2026-12-01',
    to: '2026-12-02',
    days: 2,
    interval: 'day',
    timeZone: 'Asia/Bishkek',
  },
  previousPeriod: { from: '2026-11-29', to: '2026-11-30' },
  currency: 'KGS',
  totals: {
    current: totals,
    previous: { ...totals, canceledOrders: 0, expenses: '2500.00' },
  },
  series: [
    {
      date: '2026-12-01',
      orders: 1,
      deliveredOrders: 1,
      revenue: '4000.00',
      newCustomers: 0,
      otherIncome: '0.00',
      expenses: '5000.00',
    },
    {
      date: '2026-12-02',
      orders: 3,
      deliveredOrders: 1,
      revenue: '6000.00',
      newCustomers: 1,
      otherIncome: '2000.00',
      expenses: '0.00',
    },
  ],
  ordersByStatus: [
    { status: 'NEW', count: 1 },
    { status: 'PROCESSING', count: 0 },
    { status: 'DELIVERED', count: 2 },
    { status: 'CANCELED', count: 1 },
  ],
};

const build = (type: (typeof REPORT_TYPES)[number]) =>
  buildReportModel({
    type,
    overview,
    generatedAt: new Date('2026-12-09T14:00:00Z'),
    t,
    format,
  });

const titles = (sections: ReportSection[]) => sections.map((s) => s.title);

describe('PDF report model', () => {
  it('builds every report type', () => {
    for (const type of REPORT_TYPES) {
      const model = build(type);
      expect(model.title).toBe(enMessages.AdminAnalytics.reports[type].title);
      expect(model.fileName).toBe(`${type}-report_2026-12-01_2026-12-02.pdf`);
      expect(model.sections[0].kind).toBe('kpis');
      expect(model.pageLabel).toBe('Page {page} of {total}');
    }
  });

  it('marks growth of expenses and cancellations as bad', () => {
    const finance = build('finance').sections[0];
    const expenses =
      finance.kind === 'kpis'
        ? finance.rows.find((row) => row.label === 'Expenses')
        : undefined;
    expect(expenses).toMatchObject({
      change: '+100%',
      trend: 'up',
      good: false,
    });

    const sales = build('sales').sections[0];
    const rate =
      sales.kind === 'kpis'
        ? sales.rows.find((row) => row.label === 'Cancellation rate')
        : undefined;
    expect(rate).toMatchObject({
      current: '25%',
      change: '+25 pp',
      good: false,
    });
  });

  it('shows support chats and the average reply time in the customers report', () => {
    const customers = build('customers').sections[0];
    const rows = customers.kind === 'kpis' ? customers.rows : [];
    expect(rows.find((row) => row.label === 'Support chats')).toMatchObject({
      current: '3',
    });
    expect(
      rows.find((row) => row.label === 'Average response time'),
    ).toMatchObject({ current: '90s', previous: '90s' });
  });

  it('draws income against expenses in the finance report', () => {
    const chart = build('finance').sections.find((s) => s.kind === 'chart');
    expect(chart?.kind === 'chart' && chart.groups).toEqual([
      { label: 'Dec 1', values: [4000, 5000] },
      { label: 'Dec 2', values: [8000, 0] },
    ]);
  });

  it('says when a section could not be loaded', () => {
    const products = build('products');
    expect(titles(products.sections)).toEqual([
      'Key metrics',
      'Top products by revenue',
      'Top products by quantity',
      'Revenue by category',
      'Low stock',
    ]);
    for (const section of products.sections.slice(1)) {
      expect(section.kind === 'table' && section.empty).toBe(
        enMessages.AdminAnalytics.pdf.unavailable,
      );
    }
  });
});
