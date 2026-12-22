import { BadRequestException } from '@nestjs/common';
import { OrderStatus, Prisma, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AnalyticsReportService } from './analytics-report.service.js';

type RawQuery = Prisma.Sql;

const decimal = (value: string) => new Prisma.Decimal(value);

describe('AnalyticsReportService', () => {
  const createPrismaMock = () => ({
    order: { groupBy: vi.fn().mockResolvedValue([]) },
    user: { count: vi.fn().mockResolvedValue(0) },
    orderItem: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { quantity: null } }),
    },
    product: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    financeEntry: { groupBy: vi.fn().mockResolvedValue([]) },
    $queryRaw: vi.fn().mockResolvedValue([]),
  });

  let prisma: ReturnType<typeof createPrismaMock>;
  let service: AnalyticsReportService;

  // Raw queries run in parallel: answer them by what they select.
  const answerRawQueries = (answers: {
    orders?: unknown[];
    customers?: unknown[];
    topByRevenue?: unknown[];
    topByQuantity?: unknown[];
    finance?: unknown[];
    categories?: unknown[];
    breakdowns?: Record<string, unknown[]>;
    support?: unknown[];
  }) => {
    prisma.$queryRaw.mockImplementation((query: RawQuery) => {
      const sql = query.sql;
      if (sql.includes('FROM "SupportConversation"'))
        return Promise.resolve(answers.support ?? []);
      if (sql.includes('FROM "User"'))
        return Promise.resolve(answers.customers ?? []);
      if (sql.includes('FROM "FinanceEntry"'))
        return Promise.resolve(answers.finance ?? []);
      if (sql.includes('LEFT JOIN "Category"'))
        return Promise.resolve(answers.categories ?? []);
      const breakdown =
        /o\."(paymentMethod|deliveryMethod|userType)"::text/.exec(sql);
      if (breakdown)
        return Promise.resolve(answers.breakdowns?.[breakdown[1]] ?? []);
      if (sql.includes('FROM "OrderItem"')) {
        return Promise.resolve(
          /ORDER BY SUM\(oi\."unitPrice"/.test(sql)
            ? (answers.topByRevenue ?? [])
            : (answers.topByQuantity ?? []),
        );
      }
      return Promise.resolve(answers.orders ?? []);
    });
  };

  beforeEach(() => {
    prisma = createPrismaMock();
    service = new AnalyticsReportService(prisma as unknown as PrismaService);
  });

  it('rejects a period that ends before it starts', async () => {
    await expect(
      service.getOverview({ from: '2026-12-10', to: '2026-12-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.order.groupBy).not.toHaveBeenCalled();
  });

  it('allows at most 366 days', async () => {
    await expect(
      service.getOverview({ from: '2028-01-01', to: '2028-12-31' }),
    ).resolves.toMatchObject({ period: { days: 366, interval: 'month' } });

    await expect(
      service.getOverview({ from: '2026-01-01', to: '2027-01-02' }),
    ).rejects.toThrow('The period must not exceed 366 days');
    await expect(
      service.getTopProducts({ from: '2026-01-01', to: '2027-01-02' }),
    ).rejects.toThrow('The period must not exceed 366 days');
  });

  it('compares totals with the previous period of the same length', async () => {
    prisma.order.groupBy
      .mockResolvedValueOnce([
        {
          status: OrderStatus.DELIVERED,
          _count: { _all: 4 },
          _sum: { totalAmount: decimal('10000') },
        },
        {
          status: OrderStatus.NEW,
          _count: { _all: 2 },
          _sum: { totalAmount: decimal('99999') },
        },
        {
          status: OrderStatus.CANCELED,
          _count: { _all: 1 },
          _sum: { totalAmount: decimal('500') },
        },
      ])
      .mockResolvedValueOnce([
        {
          status: OrderStatus.DELIVERED,
          _count: { _all: 1 },
          _sum: { totalAmount: decimal('2500.5') },
        },
      ]);
    prisma.user.count.mockResolvedValueOnce(3).mockResolvedValueOnce(1);
    prisma.orderItem.aggregate
      .mockResolvedValueOnce({ _sum: { quantity: 9 } })
      .mockResolvedValueOnce({ _sum: { quantity: null } });

    const report = await service.getOverview({
      from: '2026-12-01',
      to: '2026-12-07',
    });

    expect(report.previousPeriod).toEqual({
      from: '2026-11-24',
      to: '2026-11-30',
    });
    expect(report.totals.current).toEqual({
      revenue: '10000.00',
      orders: 7,
      deliveredOrders: 4,
      canceledOrders: 1,
      averageOrderValue: '2500.00',
      itemsSold: 9,
      newCustomers: 3,
      otherIncome: '0.00',
      expenses: '0.00',
      netProfit: '10000.00',
      supportConversations: 0,
      supportUnanswered: 0,
      supportAverageResponseSeconds: null,
    });
    expect(report.totals.previous).toEqual({
      revenue: '2500.50',
      orders: 1,
      deliveredOrders: 1,
      canceledOrders: 0,
      averageOrderValue: '2500.50',
      itemsSold: 0,
      newCustomers: 1,
      otherIncome: '0.00',
      expenses: '0.00',
      netProfit: '2500.50',
      supportConversations: 0,
      supportUnanswered: 0,
      supportAverageResponseSeconds: null,
    });
    expect(report.ordersByStatus).toEqual([
      { status: OrderStatus.NEW, count: 2 },
      { status: OrderStatus.PROCESSING, count: 0 },
      { status: OrderStatus.DELIVERED, count: 4 },
      { status: OrderStatus.CANCELED, count: 1 },
    ]);
  });

  it('uses store-day bounds for both periods', async () => {
    await service.getOverview({ from: '2026-12-01', to: '2026-12-07' });

    // Asia/Bishkek is UTC+6: a store day starts at 18:00 UTC the day before.
    expect(prisma.order.groupBy).toHaveBeenNthCalledWith(1, {
      by: ['status'],
      where: {
        createdAt: {
          gte: new Date('2026-11-30T18:00:00.000Z'),
          lt: new Date('2026-12-07T18:00:00.000Z'),
        },
      },
      _count: { _all: true },
      _sum: { totalAmount: true },
    });
    expect(prisma.order.groupBy).toHaveBeenNthCalledWith(2, {
      by: ['status'],
      where: {
        createdAt: {
          gte: new Date('2026-11-23T18:00:00.000Z'),
          lt: new Date('2026-11-30T18:00:00.000Z'),
        },
      },
      _count: { _all: true },
      _sum: { totalAmount: true },
    });
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: {
        role: Role.USER,
        createdAt: {
          gte: new Date('2026-11-30T18:00:00.000Z'),
          lt: new Date('2026-12-07T18:00:00.000Z'),
        },
      },
    });
    expect(prisma.orderItem.aggregate).toHaveBeenCalledWith({
      where: {
        order: {
          status: OrderStatus.DELIVERED,
          createdAt: {
            gte: new Date('2026-11-30T18:00:00.000Z'),
            lt: new Date('2026-12-07T18:00:00.000Z'),
          },
        },
      },
      _sum: { quantity: true },
    });
  });

  it('groups in the store time zone and fills empty buckets', async () => {
    answerRawQueries({
      orders: [
        {
          bucket: '2026-12-02',
          orders: 3,
          deliveredOrders: 2,
          revenue: '4500.5',
        },
      ],
      customers: [{ bucket: '2026-12-03', customers: 2 }],
    });

    const report = await service.getOverview({
      from: '2026-12-01',
      to: '2026-12-03',
    });

    expect(report.period).toEqual({
      from: '2026-12-01',
      to: '2026-12-03',
      days: 3,
      interval: 'day',
      timeZone: 'Asia/Bishkek',
    });
    expect(report.series).toEqual([
      {
        date: '2026-12-01',
        orders: 0,
        deliveredOrders: 0,
        revenue: '0.00',
        newCustomers: 0,
        otherIncome: '0.00',
        expenses: '0.00',
      },
      {
        date: '2026-12-02',
        orders: 3,
        deliveredOrders: 2,
        revenue: '4500.50',
        newCustomers: 0,
        otherIncome: '0.00',
        expenses: '0.00',
      },
      {
        date: '2026-12-03',
        orders: 0,
        deliveredOrders: 0,
        revenue: '0.00',
        newCustomers: 2,
        otherIncome: '0.00',
        expenses: '0.00',
      },
    ]);

    const orderQuery = prisma.$queryRaw.mock.calls
      .map(([query]) => query as RawQuery)
      .find((query) => query.sql.includes('FROM "Order" o'));
    expect(orderQuery?.values).toEqual(
      expect.arrayContaining([
        'day',
        'Asia/Bishkek',
        '2026-11-30T18:00:00.000Z',
        '2026-12-03T18:00:00.000Z',
      ]),
    );
  });

  it('uses weeks for a 90-day period unless an interval is given', async () => {
    const weekly = await service.getOverview({
      from: '2026-09-01',
      to: '2026-11-29',
    });
    expect(weekly.period.interval).toBe('week');
    expect(weekly.series[0].date).toBe('2026-08-31');
    expect(weekly.series.at(-1)?.date).toBe('2026-11-23');

    const daily = await service.getOverview({
      from: '2026-09-01',
      to: '2026-11-29',
      interval: 'day',
    });
    expect(daily.series).toHaveLength(90);
  });

  it('loads overview without product queries', async () => {
    await service.getOverview({ from: '2026-12-01', to: '2026-12-07' });

    expect(prisma.product.findMany).not.toHaveBeenCalled();
    // series (orders, customers, finance) + support totals for both periods
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(5);
  });

  it('reports support chats, unanswered ones and the average first reply time', async () => {
    answerRawQueries({
      support: [{ conversations: 5, unanswered: 2, averageSeconds: 754.6 }],
    });

    const report = await service.getOverview({
      from: '2026-12-01',
      to: '2026-12-07',
    });

    expect(report.totals.current).toMatchObject({
      supportConversations: 5,
      supportUnanswered: 2,
      supportAverageResponseSeconds: 755,
    });
    const supportQuery = prisma.$queryRaw.mock.calls
      .map(([query]) => query as RawQuery)
      .find((query) => query.sql.includes('FROM "SupportConversation"'));
    expect(supportQuery?.sql).toContain(`m."sender" = 'MANAGER'`);
    expect(supportQuery?.values).toEqual([
      new Date('2026-11-30T18:00:00.000Z'),
      new Date('2026-12-07T18:00:00.000Z'),
    ]);
  });

  it('returns top products in the requested language', async () => {
    const topProduct = {
      productId: 'sofa',
      productName: 'Диван (в заказе)',
      productSlug: 'sofa-old',
      name: 'Диван',
      nameKy: 'Диван KY',
      nameEn: 'Sofa',
      slug: 'sofa',
      quantity: 2,
      revenue: '30000',
    };
    const deletedProduct = {
      productId: null,
      productName: 'Удалённый стул',
      productSlug: 'old-chair',
      name: null,
      nameKy: null,
      nameEn: null,
      slug: null,
      quantity: 5,
      revenue: '5000.5',
    };
    answerRawQueries({
      topByRevenue: [topProduct, deletedProduct],
      topByQuantity: [deletedProduct, topProduct],
    });

    const report = await service.getTopProducts({
      from: '2026-12-01',
      to: '2026-12-07',
      locale: 'en',
    });

    expect(report.period).toEqual({ from: '2026-12-01', to: '2026-12-07' });
    expect(report.byRevenue).toEqual([
      {
        productId: 'sofa',
        name: 'Sofa',
        slug: 'sofa',
        quantity: 2,
        revenue: '30000.00',
      },
      {
        productId: null,
        name: 'Удалённый стул',
        slug: 'old-chair',
        quantity: 5,
        revenue: '5000.50',
      },
    ]);
    expect(report.byQuantity.map((item) => item.slug)).toEqual([
      'old-chair',
      'sofa',
    ]);
  });

  it('lists active products at or below the stock threshold', async () => {
    prisma.product.findMany.mockResolvedValue([
      {
        id: 'chair',
        name: 'Стул',
        nameKy: 'Отургуч',
        nameEn: null,
        slug: 'chair',
        stock: 0,
      },
    ]);
    prisma.product.count.mockResolvedValue(12);

    const report = await service.getLowStock({ locale: 'ky', threshold: 3 });

    expect(report).toEqual({
      threshold: 3,
      total: 12,
      items: [{ id: 'chair', name: 'Отургуч', slug: 'chair', stock: 0 }],
    });
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true, stock: { lte: 3 } },
        orderBy: [{ stock: 'asc' }, { name: 'asc' }],
        take: 10,
      }),
    );
  });

  it('uses a stock threshold of 5 by default', async () => {
    const report = await service.getLowStock({});

    expect(report.threshold).toBe(5);
    expect(prisma.product.count).toHaveBeenCalledWith({
      where: { isActive: true, stock: { lte: 5 } },
    });
  });

  it('adds manual income and expenses to totals and the series', async () => {
    prisma.order.groupBy.mockResolvedValueOnce([
      {
        status: OrderStatus.DELIVERED,
        _count: { _all: 2 },
        _sum: { totalAmount: decimal('10000') },
      },
    ]);
    prisma.financeEntry.groupBy
      .mockResolvedValueOnce([
        { type: 'INCOME', _sum: { amount: decimal('1500') } },
        { type: 'EXPENSE', _sum: { amount: decimal('4000.25') } },
      ])
      .mockResolvedValueOnce([]);
    answerRawQueries({
      finance: [{ bucket: '2026-12-02', income: '1500', expenses: '4000.25' }],
    });

    const report = await service.getOverview({
      from: '2026-12-01',
      to: '2026-12-02',
    });

    expect(report.totals.current).toMatchObject({
      revenue: '10000.00',
      otherIncome: '1500.00',
      expenses: '4000.25',
      netProfit: '7499.75',
    });
    expect(report.totals.previous.netProfit).toBe('0.00');
    expect(report.series[1]).toMatchObject({
      date: '2026-12-02',
      otherIncome: '1500.00',
      expenses: '4000.25',
    });
    // Entries are stored per store day, so the period is compared as dates.
    expect(prisma.financeEntry.groupBy).toHaveBeenNthCalledWith(1, {
      by: ['type'],
      where: {
        occurredOn: {
          gte: new Date('2026-12-01T00:00:00.000Z'),
          lte: new Date('2026-12-02T00:00:00.000Z'),
        },
      },
      _sum: { amount: true },
    });
    const financeQuery = prisma.$queryRaw.mock.calls
      .map(([query]) => query as RawQuery)
      .find((query) => query.sql.includes('FROM "FinanceEntry"'));
    expect(financeQuery?.values).toEqual(
      expect.arrayContaining(['day', '2026-12-01', '2026-12-02']),
    );
  });

  it('breaks orders down by category, payment, delivery and customer type', async () => {
    answerRawQueries({
      categories: [
        {
          categoryId: 'sofas',
          name: 'Диваны',
          nameKy: null,
          nameEn: 'Sofas',
          quantity: 3,
          revenue: '45000',
        },
        {
          categoryId: null,
          name: null,
          nameKy: null,
          nameEn: null,
          quantity: 1,
          revenue: '500',
        },
      ],
      breakdowns: {
        paymentMethod: [{ key: 'MBANK', orders: 2, revenue: '30000' }],
        deliveryMethod: [{ key: 'PICKUP', orders: 3, revenue: '45500' }],
        userType: [{ key: 'COMPANY', orders: 1, revenue: '15000' }],
      },
    });

    const report = await service.getBreakdowns({
      from: '2026-12-01',
      to: '2026-12-31',
      locale: 'en',
    });

    expect(report.byCategory).toEqual([
      { categoryId: 'sofas', name: 'Sofas', quantity: 3, revenue: '45000.00' },
      { categoryId: null, name: null, quantity: 1, revenue: '500.00' },
    ]);
    expect(report.byPaymentMethod).toEqual([
      { key: 'CASH_ON_DELIVERY', orders: 0, revenue: '0.00' },
      { key: 'MBANK', orders: 2, revenue: '30000.00' },
      { key: 'O_DENGI', orders: 0, revenue: '0.00' },
      { key: 'ELKART', orders: 0, revenue: '0.00' },
      { key: 'BANK_TRANSFER', orders: 0, revenue: '0.00' },
    ]);
    expect(report.byDeliveryMethod).toEqual([
      { key: 'COURIER', orders: 0, revenue: '0.00' },
      { key: 'PICKUP', orders: 3, revenue: '45500.00' },
    ]);
    expect(report.byCustomerType).toEqual([
      { key: 'INDIVIDUAL', orders: 0, revenue: '0.00' },
      { key: 'COMPANY', orders: 1, revenue: '15000.00' },
    ]);

    await expect(
      service.getBreakdowns({ from: '2026-12-31', to: '2026-12-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
