import { OrderStatus, Prisma, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AnalyticsService } from './analytics.service.js';

describe('AnalyticsService', () => {
  let prisma: any;
  let service: AnalyticsService;

  beforeEach(() => {
    prisma = {
      order: {
        count: vi.fn().mockResolvedValue(0),
        groupBy: vi.fn().mockResolvedValue([]),
        aggregate: vi.fn().mockResolvedValue({
          _sum: { totalAmount: null },
        }),
      },
      user: {
        count: vi.fn().mockResolvedValue(0),
      },
      product: {
        count: vi.fn().mockResolvedValue(0),
      },
    };
    service = new AnalyticsService(prisma as PrismaService);
  });

  it('counts only customer accounts and active products', async () => {
    prisma.user.count.mockResolvedValue(8);
    prisma.product.count.mockResolvedValue(5);

    await expect(service.getSummary()).resolves.toMatchObject({
      totalUsers: 8,
      totalProducts: 5,
    });

    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { role: Role.USER },
    });
    expect(prisma.product.count).toHaveBeenCalledWith({
      where: { isActive: true },
    });
  });

  it('counts every order status with one grouped query', async () => {
    prisma.order.count.mockResolvedValue(10);
    prisma.order.groupBy.mockResolvedValue([
      { status: OrderStatus.NEW, _count: { _all: 2 } },
      { status: OrderStatus.PROCESSING, _count: { _all: 3 } },
      { status: OrderStatus.DELIVERED, _count: { _all: 4 } },
      { status: OrderStatus.CANCELED, _count: { _all: 1 } },
    ]);
    prisma.order.aggregate.mockResolvedValue({
      _sum: { totalAmount: new Prisma.Decimal('123.45') },
    });

    await expect(service.getSummary()).resolves.toEqual({
      totalOrders: 10,
      totalRevenue: '123.45',
      newOrders: 2,
      processingOrders: 3,
      deliveredOrders: 4,
      canceledOrders: 1,
      totalUsers: 0,
      totalProducts: 0,
    });

    expect(prisma.order.groupBy).toHaveBeenCalledOnce();
    expect(prisma.order.groupBy).toHaveBeenCalledWith({
      by: ['status'],
      _count: { _all: true },
    });
    expect(prisma.order.count).toHaveBeenCalledOnce();
    expect(prisma.order.count).toHaveBeenCalledWith();
  });

  it('returns zero for statuses without groups', async () => {
    await expect(service.getSummary()).resolves.toMatchObject({
      totalOrders: 0,
      newOrders: 0,
      processingOrders: 0,
      deliveredOrders: 0,
      canceledOrders: 0,
      totalRevenue: '0',
    });

    expect(prisma.order.groupBy).toHaveBeenCalledOnce();
  });
});
