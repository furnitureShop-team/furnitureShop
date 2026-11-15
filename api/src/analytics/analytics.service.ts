import { Injectable } from '@nestjs/common';
import { OrderStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary() {
    const [
      totalOrders,
      statusGroups,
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

    const statusCounts = new Map(
      statusGroups.map((group) => [group.status, group._count._all]),
    );

    const totalRevenue =
      revenueAggregate._sum.totalAmount ?? new Prisma.Decimal(0);

    return {
      totalOrders,
      totalRevenue: totalRevenue.toString(),
      newOrders: statusCounts.get(OrderStatus.NEW) ?? 0,
      processingOrders: statusCounts.get(OrderStatus.PROCESSING) ?? 0,
      deliveredOrders: statusCounts.get(OrderStatus.DELIVERED) ?? 0,
      canceledOrders: statusCounts.get(OrderStatus.CANCELED) ?? 0,

      totalUsers,
      totalProducts,
    };
  }

  async getManagerSummary() {
    const [
      totalOrders,
      newOrders,
      processingOrders,
      deliveredOrders,
      canceledOrders,
      latestOrders,
    ] = await Promise.all([
      this.prisma.order.count(),

      this.prisma.order.count({
        where: { status: OrderStatus.NEW },
      }),

      this.prisma.order.count({
        where: { status: OrderStatus.PROCESSING },
      }),

      this.prisma.order.count({
        where: { status: OrderStatus.DELIVERED },
      }),

      this.prisma.order.count({
        where: { status: OrderStatus.CANCELED },
      }),

      this.prisma.order.findMany({
        take: 5,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          totalAmount: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      totalOrders,
      newOrders,
      processingOrders,
      deliveredOrders,
      canceledOrders,
      latestOrders: latestOrders.map((order) => ({
        ...order,
        totalAmount: order.totalAmount.toString(),
      })),
    };
  }
}
