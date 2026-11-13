import { Injectable } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary() {
    const [
      totalOrders,
      newOrders,
      processingOrders,
      deliveredOrders,
      canceledOrders,
      totalUsers,
      totalProducts,
      revenueAggregate,
    ] = await Promise.all([
      this.prisma.order.count(),

      this.prisma.order.count({
        where: {
          status: OrderStatus.NEW,
        },
      }),

      this.prisma.order.count({
        where: {
          status: OrderStatus.PROCESSING,
        },
      }),

      this.prisma.order.count({
        where: {
          status: OrderStatus.DELIVERED,
        },
      }),

      this.prisma.order.count({
        where: {
          status: OrderStatus.CANCELED,
        },
      }),

      this.prisma.user.count(),

      this.prisma.product.count(),

      this.prisma.order.aggregate({
        where: {
          status: OrderStatus.DELIVERED,
        },
        _sum: {
          totalAmount: true,
        },
      }),
    ]);

    const totalRevenue =
      revenueAggregate._sum.totalAmount ?? new Prisma.Decimal(0);

    return {
      totalOrders,
      totalRevenue: totalRevenue.toString(),
      newOrders,
      processingOrders,
      deliveredOrders,
      canceledOrders,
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
