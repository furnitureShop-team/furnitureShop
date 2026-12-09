import { BadRequestException, Injectable } from '@nestjs/common';
import { OrderStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { getBusinessDateRange } from '../orders/order-date-range.js';
import {
  normalizeCatalogLocale,
  resolveCatalogText,
  type SupportedLocale,
} from '../common/utils/localized-catalog-text.js';
import {
  ANALYTICS_TIME_ZONE,
  MAX_ANALYTICS_RANGE_DAYS,
  bucketKeys,
  daysInPeriod,
  defaultInterval,
  previousPeriod,
  type AnalyticsInterval,
  type DatePeriod,
} from './analytics-period.js';
import type {
  AnalyticsLowStockQueryDto,
  AnalyticsPeriodQueryDto,
  AnalyticsTopProductsQueryDto,
} from './dto/analytics-report-query.dto.js';

export const DEFAULT_LOW_STOCK_THRESHOLD = 5;
const TOP_PRODUCTS_LIMIT = 10;
const LOW_STOCK_LIMIT = 10;
const ORDER_STATUSES = Object.values(OrderStatus);

interface UtcRange {
  start: Date;
  endExclusive: Date;
}

export interface AnalyticsTotals {
  revenue: string;
  orders: number;
  deliveredOrders: number;
  canceledOrders: number;
  averageOrderValue: string;
  itemsSold: number;
  newCustomers: number;
}

export interface AnalyticsSeriesPoint {
  date: string;
  orders: number;
  deliveredOrders: number;
  revenue: string;
  newCustomers: number;
}

export interface AnalyticsTopProduct {
  productId: string | null;
  name: string;
  slug: string;
  quantity: number;
  revenue: string;
}

export interface AnalyticsOverview {
  period: DatePeriod & {
    days: number;
    interval: AnalyticsInterval;
    timeZone: string;
  };
  previousPeriod: DatePeriod;
  currency: string;
  totals: { current: AnalyticsTotals; previous: AnalyticsTotals };
  series: AnalyticsSeriesPoint[];
  ordersByStatus: { status: OrderStatus; count: number }[];
}

export interface AnalyticsTopProducts {
  period: DatePeriod;
  byRevenue: AnalyticsTopProduct[];
  byQuantity: AnalyticsTopProduct[];
}

export interface AnalyticsLowStock {
  threshold: number;
  total: number;
  items: { id: string; name: string; slug: string; stock: number }[];
}

interface OrderBucketRow {
  bucket: string;
  orders: number;
  deliveredOrders: number;
  revenue: string;
}

interface CustomerBucketRow {
  bucket: string;
  customers: number;
}

interface TopProductRow {
  productId: string | null;
  productName: string;
  productSlug: string;
  name: string | null;
  nameKy: string | null;
  nameEn: string | null;
  slug: string | null;
  quantity: number;
  revenue: string;
}

const money = (value: Prisma.Decimal.Value | null | undefined) =>
  new Prisma.Decimal(value ?? 0).toFixed(2);

/**
 * Period analytics for the admin dashboard, calculated from existing orders,
 * order items, products and users (no extra tables).
 *
 * - Revenue, average order value, items sold and top products count delivered
 *   orders only, like the all-time summary.
 * - Orders and orders by status count every order created in the period.
 * - Days, weeks (from Monday) and months are grouped in the store time zone.
 *
 * The dashboard loads the three sections separately, so one failed request
 * does not hide the others.
 */
@Injectable()
export class AnalyticsReportService {
  constructor(private readonly prisma: PrismaService) {}

  /** Totals vs the previous period, chart series and orders by status. */
  async getOverview(
    query: AnalyticsPeriodQueryDto,
  ): Promise<AnalyticsOverview> {
    const { period, days } = this.validatePeriod(query);
    const interval = query.interval ?? defaultInterval(days);
    const previous = previousPeriod(period);
    const currentRange = this.toUtcRange(period);

    const [currentTotals, previousTotals, orderBuckets, customerBuckets] =
      await Promise.all([
        this.getTotals(currentRange),
        this.getTotals(this.toUtcRange(previous)),
        this.getOrderBuckets(currentRange, interval),
        this.getCustomerBuckets(currentRange, interval),
      ]);

    return {
      period: { ...period, days, interval, timeZone: ANALYTICS_TIME_ZONE },
      previousPeriod: previous,
      currency: 'KGS',
      totals: {
        current: currentTotals.totals,
        previous: previousTotals.totals,
      },
      series: this.buildSeries(period, interval, orderBuckets, customerBuckets),
      ordersByStatus: ORDER_STATUSES.map((status) => ({
        status,
        count: currentTotals.statusCounts.get(status) ?? 0,
      })),
    };
  }

  /** Best-selling delivered products of the period, by revenue and by quantity. */
  async getTopProducts(
    query: AnalyticsTopProductsQueryDto,
  ): Promise<AnalyticsTopProducts> {
    const { period } = this.validatePeriod(query);
    const locale = normalizeCatalogLocale(query.locale);
    const range = this.toUtcRange(period);

    const [byRevenue, byQuantity] = await Promise.all([
      this.findTopProducts(range, 'revenue', locale),
      this.findTopProducts(range, 'quantity', locale),
    ]);

    return { period, byRevenue, byQuantity };
  }

  /** Active products with stock at or below the threshold (current state). */
  async getLowStock(
    query: AnalyticsLowStockQueryDto,
  ): Promise<AnalyticsLowStock> {
    const threshold = query.threshold ?? DEFAULT_LOW_STOCK_THRESHOLD;
    const locale = normalizeCatalogLocale(query.locale);
    const where = { isActive: true, stock: { lte: threshold } };

    const [products, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: [{ stock: 'asc' }, { name: 'asc' }],
        take: LOW_STOCK_LIMIT,
        select: {
          id: true,
          name: true,
          nameKy: true,
          nameEn: true,
          slug: true,
          stock: true,
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      threshold,
      total,
      items: products.map((product) => ({
        id: product.id,
        name:
          resolveCatalogText(
            locale,
            { ru: product.name, ky: product.nameKy, en: product.nameEn },
            product.name,
          ) ?? product.name,
        slug: product.slug,
        stock: product.stock,
      })),
    };
  }

  private validatePeriod(query: DatePeriod) {
    const period: DatePeriod = { from: query.from, to: query.to };

    if (period.from > period.to) {
      throw new BadRequestException(
        'to must be the same as or later than from',
      );
    }

    const days = daysInPeriod(period);
    if (days > MAX_ANALYTICS_RANGE_DAYS) {
      throw new BadRequestException(
        `The period must not exceed ${MAX_ANALYTICS_RANGE_DAYS} days`,
      );
    }

    return { period, days };
  }

  private toUtcRange(period: DatePeriod): UtcRange {
    const { start, endExclusive } = getBusinessDateRange(
      period.from,
      period.to,
    );

    return { start: start!, endExclusive: endExclusive! };
  }

  private async getTotals(range: UtcRange) {
    const createdAt = { gte: range.start, lt: range.endExclusive };

    const [statusGroups, newCustomers, items] = await Promise.all([
      this.prisma.order.groupBy({
        by: ['status'],
        where: { createdAt },
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      this.prisma.user.count({ where: { role: Role.USER, createdAt } }),
      this.prisma.orderItem.aggregate({
        where: { order: { status: OrderStatus.DELIVERED, createdAt } },
        _sum: { quantity: true },
      }),
    ]);

    const statusCounts = new Map<OrderStatus, number>();
    let orders = 0;
    let revenue = new Prisma.Decimal(0);

    for (const group of statusGroups) {
      statusCounts.set(group.status, group._count._all);
      orders += group._count._all;

      if (group.status === OrderStatus.DELIVERED) {
        revenue = new Prisma.Decimal(group._sum.totalAmount ?? 0);
      }
    }

    const deliveredOrders = statusCounts.get(OrderStatus.DELIVERED) ?? 0;

    const totals: AnalyticsTotals = {
      revenue: money(revenue),
      orders,
      deliveredOrders,
      canceledOrders: statusCounts.get(OrderStatus.CANCELED) ?? 0,
      averageOrderValue: money(
        deliveredOrders > 0 ? revenue.div(deliveredOrders) : 0,
      ),
      itemsSold: items._sum.quantity ?? 0,
      newCustomers,
    };

    return { totals, statusCounts };
  }

  // "createdAt" is stored as UTC without a time zone: convert it to the store
  // time zone before truncating, and compare with UTC bounds as timestamps.
  private bucketExpression(column: Prisma.Sql, interval: AnalyticsInterval) {
    return Prisma.sql`to_char(date_trunc(${interval}::text, (${column} AT TIME ZONE 'UTC') AT TIME ZONE ${ANALYTICS_TIME_ZONE}::text), 'YYYY-MM-DD')`;
  }

  private rangeCondition(column: Prisma.Sql, range: UtcRange) {
    return Prisma.sql`${column} >= (${range.start.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND ${column} < (${range.endExclusive.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
  }

  private getOrderBuckets(range: UtcRange, interval: AnalyticsInterval) {
    const createdAt = Prisma.sql`o."createdAt"`;

    return this.prisma.$queryRaw<OrderBucketRow[]>(Prisma.sql`
      SELECT ${this.bucketExpression(createdAt, interval)} AS "bucket",
        COUNT(*)::int AS "orders",
        (COUNT(*) FILTER (WHERE o."status" = 'DELIVERED'))::int AS "deliveredOrders",
        COALESCE(SUM(o."totalAmount") FILTER (WHERE o."status" = 'DELIVERED'), 0)::text AS "revenue"
      FROM "Order" o
      WHERE ${this.rangeCondition(createdAt, range)}
      GROUP BY 1
      ORDER BY 1
    `);
  }

  private getCustomerBuckets(range: UtcRange, interval: AnalyticsInterval) {
    const createdAt = Prisma.sql`u."createdAt"`;

    return this.prisma.$queryRaw<CustomerBucketRow[]>(Prisma.sql`
      SELECT ${this.bucketExpression(createdAt, interval)} AS "bucket",
        COUNT(*)::int AS "customers"
      FROM "User" u
      WHERE u."role" = 'USER' AND ${this.rangeCondition(createdAt, range)}
      GROUP BY 1
      ORDER BY 1
    `);
  }

  private async findTopProducts(
    range: UtcRange,
    sortBy: 'revenue' | 'quantity',
    locale: SupportedLocale,
  ): Promise<AnalyticsTopProduct[]> {
    const revenue = Prisma.sql`SUM(oi."unitPrice" * oi."quantity")`;
    const quantity = Prisma.sql`SUM(oi."quantity")`;
    const order =
      sortBy === 'revenue'
        ? Prisma.sql`${revenue} DESC, ${quantity} DESC`
        : Prisma.sql`${quantity} DESC, ${revenue} DESC`;

    // Items of deleted products keep their name and slug from the order.
    const rows = await this.prisma.$queryRaw<TopProductRow[]>(Prisma.sql`
      SELECT oi."productId" AS "productId",
        (ARRAY_AGG(oi."productName" ORDER BY o."createdAt" DESC))[1] AS "productName",
        (ARRAY_AGG(oi."productSlug" ORDER BY o."createdAt" DESC))[1] AS "productSlug",
        p."name" AS "name",
        p."nameKy" AS "nameKy",
        p."nameEn" AS "nameEn",
        p."slug" AS "slug",
        ${quantity}::int AS "quantity",
        ${revenue}::text AS "revenue"
      FROM "OrderItem" oi
      JOIN "Order" o ON o."id" = oi."orderId"
      LEFT JOIN "Product" p ON p."id" = oi."productId"
      WHERE o."status" = 'DELIVERED' AND ${this.rangeCondition(Prisma.sql`o."createdAt"`, range)}
      GROUP BY oi."productId", p."id",
        CASE WHEN oi."productId" IS NULL THEN oi."productSlug" END
      ORDER BY ${order}
      LIMIT ${TOP_PRODUCTS_LIMIT}
    `);

    return rows.map((row) => ({
      productId: row.productId,
      name:
        (row.name !== null
          ? resolveCatalogText(
              locale,
              { ru: row.name, ky: row.nameKy, en: row.nameEn },
              row.name,
            )
          : null) ?? row.productName,
      slug: row.slug ?? row.productSlug,
      quantity: row.quantity,
      revenue: money(row.revenue),
    }));
  }

  private buildSeries(
    period: DatePeriod,
    interval: AnalyticsInterval,
    orderBuckets: OrderBucketRow[],
    customerBuckets: CustomerBucketRow[],
  ): AnalyticsSeriesPoint[] {
    const orders = new Map(orderBuckets.map((row) => [row.bucket, row]));
    const customers = new Map(
      customerBuckets.map((row) => [row.bucket, row.customers]),
    );

    return bucketKeys(period, interval).map((date) => {
      const row = orders.get(date);

      return {
        date,
        orders: row?.orders ?? 0,
        deliveredOrders: row?.deliveredOrders ?? 0,
        revenue: money(row?.revenue),
        newCustomers: customers.get(date) ?? 0,
      };
    });
  }
}
