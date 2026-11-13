import { describe, expect, it, vi } from 'vitest';
import { OrderStatus, Prisma } from '@prisma/client';
import { AnalyticsService } from './analytics.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('AnalyticsService - Manager summary', () => {
  const createService = () => {
    const prisma = {
      order: {
        count: vi.fn(),
        findMany: vi.fn(),
      },
    };

    const service = new AnalyticsService(prisma as unknown as PrismaService);

    return { service, prisma };
  };

  it('returns order counts and the latest orders', async () => {
    const { service, prisma } = createService();

    prisma.order.count
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(1);

    const createdAt = new Date('2026-11-11T10:00:00Z');

    prisma.order.findMany.mockResolvedValue([
      {
        id: 'order-1',
        status: OrderStatus.NEW,
        totalAmount: new Prisma.Decimal('15000'),
        createdAt,
      },
    ]);

    const result = await service.getManagerSummary();

    expect(result).toEqual({
      totalOrders: 10,
      newOrders: 3,
      processingOrders: 2,
      deliveredOrders: 4,
      canceledOrders: 1,
      latestOrders: [
        {
          id: 'order-1',
          status: OrderStatus.NEW,
          totalAmount: '15000',
          createdAt,
        },
      ],
    });

    expect(prisma.order.findMany).toHaveBeenCalledWith({
      take: 5,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        totalAmount: true,
        createdAt: true,
      },
    });
  });

  it('returns zero counts and an empty list when there are no orders', async () => {
    const { service, prisma } = createService();

    prisma.order.count.mockResolvedValue(0);
    prisma.order.findMany.mockResolvedValue([]);

    const result = await service.getManagerSummary();

    expect(result).toEqual({
      totalOrders: 0,
      newOrders: 0,
      processingOrders: 0,
      deliveredOrders: 0,
      canceledOrders: 0,
      latestOrders: [],
    });
  });

  it('propagates database errors', async () => {
    const { service, prisma } = createService();

    prisma.order.count.mockRejectedValue(new Error('Database unavailable'));

    prisma.order.findMany.mockResolvedValue([]);

    await expect(service.getManagerSummary()).rejects.toThrow(
      'Database unavailable',
    );
  });
});
