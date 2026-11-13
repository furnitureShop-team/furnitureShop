import { Injectable } from '@nestjs/common';
import { OrderStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary() {
    const [
      totalOrders,
      orderStatusGroups,
      totalUsers,
      totalProducts,
      revenueAggregate,
    ] = await Promise.all([
      this.prisma.order.count(),

      this.prisma.order.groupBy({
        by: ['status'],
        _count: {
          _all: true,
        },
      }),

      this.prisma.user.count({
        where: {
          role: Role.USER,
        },
      }),

      this.prisma.product.count({
        where: {
          isActive: true,
        },
      }),

      this.prisma.order.aggregate({
        where: {
          status: OrderStatus.DELIVERED,
        },
        _sum: {
          totalAmount: true,
        },
      }),
    ]);

    const orderCountsByStatus = new Map(
      orderStatusGroups.map(({ status, _count }) => [status, _count._all]),
    );
    const getOrderCount = (status: OrderStatus) =>
      orderCountsByStatus.get(status) ?? 0;

    const totalRevenue =
      revenueAggregate._sum.totalAmount ?? new Prisma.Decimal(0);

    return {
      totalOrders,
      totalRevenue: totalRevenue.toString(),
      newOrders: getOrderCount(OrderStatus.NEW),
      processingOrders: getOrderCount(OrderStatus.PROCESSING),
      deliveredOrders: getOrderCount(OrderStatus.DELIVERED),
      canceledOrders: getOrderCount(OrderStatus.CANCELED),
      totalUsers,
      totalProducts,
    };
  }
}
