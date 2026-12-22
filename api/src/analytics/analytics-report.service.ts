import { BadRequestException, Injectable } from '@nestjs/common';
import {
  DeliveryMethod,
  FinanceEntryType,
  OrderStatus,
  PaymentMethod,
  Prisma,
  Role,
  UserType,
} from '@prisma/client';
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
  AnalyticsBreakdownsQueryDto,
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
  /** Manual finance entries of the period (see FinanceEntry). */
  otherIncome: string;
  expenses: string;
  /** revenue + otherIncome - expenses */
  netProfit: string;
  /** Support chats started in the period (one per visitor session). */
  supportConversations: number;
  /** Of those, chats a manager has not answered yet. */
  supportUnanswered: number;
  /**
   * Average time from the start of a chat to the first manager reply, in
   * seconds, over the answered chats of the period; null without any.
   */
  supportAverageResponseSeconds: number | null;
}

export interface AnalyticsSeriesPoint {
  date: string;
  orders: number;
  deliveredOrders: number;
  revenue: string;
  newCustomers: number;
  otherIncome: string;
  expenses: string;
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

export interface AnalyticsBreakdownRow<T extends string> {
  key: T;
  orders: number;
  revenue: string;
}

export interface AnalyticsBreakdowns {
  period: DatePeriod;
  byCategory: {
    categoryId: string | null;
    name: string | null;
    quantity: number;
    revenue: string;
  }[];
  byPaymentMethod: AnalyticsBreakdownRow<PaymentMethod>[];
  byDeliveryMethod: AnalyticsBreakdownRow<DeliveryMethod>[];
  byCustomerType: AnalyticsBreakdownRow<UserType>[];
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

interface FinanceBucketRow {
  bucket: string;
  income: string;
  expenses: string;
}

interface BreakdownRow {
  key: string;
  orders: number;
  revenue: string;
}

interface CategoryRow {
  categoryId: string | null;
  name: string | null;
  nameKy: string | null;
  nameEn: string | null;
  quantity: number;
  revenue: string;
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

/** Bounds for a DATE column: Prisma reads DATE values as UTC midnight. */
export const dateOnly = (date: string) => new Date(`${date}T00:00:00.000Z`);
const dateOnlyRange = (period: DatePeriod) => ({
  gte: dateOnly(period.from),
  lte: dateOnly(period.to),
});

/**
 * Period analytics for the admin dashboard, calculated from orders, order
 * items, products, users and manual finance entries.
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

    const [
      currentTotals,
      previousTotals,
      orderBuckets,
      customerBuckets,
      financeBuckets,
    ] = await Promise.all([
      this.getTotals(currentRange, period),
      this.getTotals(this.toUtcRange(previous), previous),
      this.getOrderBuckets(currentRange, interval),
      this.getCustomerBuckets(currentRange, interval),
      this.getFinanceBuckets(period, interval),
    ]);

    return {
      period: { ...period, days, interval, timeZone: ANALYTICS_TIME_ZONE },
      previousPeriod: previous,
      currency: 'KGS',
      totals: {
        current: currentTotals.totals,
        previous: previousTotals.totals,
      },
      series: this.buildSeries(
        period,
        interval,
        orderBuckets,
        customerBuckets,
        financeBuckets,
      ),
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

  private async getTotals(range: UtcRange, period: DatePeriod) {
    const createdAt = { gte: range.start, lt: range.endExclusive };

    const [statusGroups, newCustomers, items, financeGroups, support] =
      await Promise.all([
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
        this.prisma.financeEntry.groupBy({
          by: ['type'],
          where: { occurredOn: dateOnlyRange(period) },
          _sum: { amount: true },
        }),
        this.getSupportTotals(range),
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
    const financeSum = (type: FinanceEntryType) =>
      new Prisma.Decimal(
        financeGroups.find((group) => group.type === type)?._sum.amount ?? 0,
      );
    const otherIncome = financeSum(FinanceEntryType.INCOME);
    const expenses = financeSum(FinanceEntryType.EXPENSE);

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
      otherIncome: money(otherIncome),
      expenses: money(expenses),
      netProfit: money(revenue.plus(otherIncome).minus(expenses)),
      ...support,
    };

    return { totals, statusCounts };
  }

  // Support chat columns are timestamptz, so the UTC range applies directly.
  // First reply = earliest manager message of each chat.
  private async getSupportTotals(range: UtcRange) {
    const [row] = await this.prisma.$queryRaw<
      {
        conversations: number;
        unanswered: number;
        averageSeconds: number | null;
      }[]
    >(Prisma.sql`
      SELECT
        COUNT(*)::int AS "conversations",
        COUNT(*) FILTER (WHERE reply."firstReplyAt" IS NULL)::int AS "unanswered",
        AVG(EXTRACT(EPOCH FROM (reply."firstReplyAt" - c."createdAt")))::float8
          AS "averageSeconds"
      FROM "SupportConversation" c
      LEFT JOIN LATERAL (
        SELECT MIN(m."createdAt") AS "firstReplyAt"
        FROM "SupportMessage" m
        WHERE m."conversationId" = c."id" AND m."sender" = 'MANAGER'
      ) reply ON TRUE
      WHERE c."createdAt" >= ${range.start} AND c."createdAt" < ${range.endExclusive}
    `);

    return {
      supportConversations: row?.conversations ?? 0,
      supportUnanswered: row?.unanswered ?? 0,
      supportAverageResponseSeconds:
        row?.averageSeconds == null ? null : Math.round(row.averageSeconds),
    };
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

  // "occurredOn" is already a calendar day of the store, no time zone shift.
  private getFinanceBuckets(period: DatePeriod, interval: AnalyticsInterval) {
    return this.prisma.$queryRaw<FinanceBucketRow[]>(Prisma.sql`
      SELECT to_char(date_trunc(${interval}::text, f."occurredOn"::timestamp), 'YYYY-MM-DD') AS "bucket",
        COALESCE(SUM(f."amount") FILTER (WHERE f."type" = 'INCOME'), 0)::text AS "income",
        COALESCE(SUM(f."amount") FILTER (WHERE f."type" = 'EXPENSE'), 0)::text AS "expenses"
      FROM "FinanceEntry" f
      WHERE f."occurredOn" >= ${period.from}::date AND f."occurredOn" <= ${period.to}::date
      GROUP BY 1
      ORDER BY 1
    `);
  }

  /** Delivered revenue by category; orders and revenue by payment, delivery and customer type. */
  async getBreakdowns(
    query: AnalyticsBreakdownsQueryDto,
  ): Promise<AnalyticsBreakdowns> {
    const { period } = this.validatePeriod(query);
    const locale = normalizeCatalogLocale(query.locale);
    const range = this.toUtcRange(period);
    const createdAt = Prisma.sql`o."createdAt"`;

    // The column name comes from this fixed list, never from the request.
    const breakdownBy = (
      column: 'paymentMethod' | 'deliveryMethod' | 'userType',
    ) =>
      this.prisma.$queryRaw<BreakdownRow[]>(Prisma.sql`
        SELECT o.${Prisma.raw(`"${column}"`)}::text AS "key",
          COUNT(*)::int AS "orders",
          COALESCE(SUM(o."totalAmount") FILTER (WHERE o."status" = 'DELIVERED'), 0)::text AS "revenue"
        FROM "Order" o
        WHERE ${this.rangeCondition(createdAt, range)}
        GROUP BY 1
      `);

    const [categories, payment, delivery, customer] = await Promise.all([
      this.prisma.$queryRaw<CategoryRow[]>(Prisma.sql`
        SELECT c."id" AS "categoryId",
          c."name" AS "name",
          c."nameKy" AS "nameKy",
          c."nameEn" AS "nameEn",
          SUM(oi."quantity")::int AS "quantity",
          SUM(oi."unitPrice" * oi."quantity")::text AS "revenue"
        FROM "OrderItem" oi
        JOIN "Order" o ON o."id" = oi."orderId"
        LEFT JOIN "Product" p ON p."id" = oi."productId"
        LEFT JOIN "Category" c ON c."id" = p."categoryId"
        WHERE o."status" = 'DELIVERED' AND ${this.rangeCondition(createdAt, range)}
        GROUP BY c."id"
        ORDER BY SUM(oi."unitPrice" * oi."quantity") DESC
      `),
      breakdownBy('paymentMethod'),
      breakdownBy('deliveryMethod'),
      breakdownBy('userType'),
    ]);

    // Every option is listed, also with zero orders, in enum order.
    const complete = <T extends string>(keys: T[], rows: BreakdownRow[]) =>
      keys.map((key) => {
        const row = rows.find((item) => item.key === key);
        return { key, orders: row?.orders ?? 0, revenue: money(row?.revenue) };
      });

    return {
      period,
      byCategory: categories.map((row) => ({
        categoryId: row.categoryId,
        // null: items of deleted products
        name:
          row.name === null
            ? null
            : (resolveCatalogText(
                locale,
                { ru: row.name, ky: row.nameKy, en: row.nameEn },
                row.name,
              ) ?? row.name),
        quantity: row.quantity,
        revenue: money(row.revenue),
      })),
      byPaymentMethod: complete(Object.values(PaymentMethod), payment),
      byDeliveryMethod: complete(Object.values(DeliveryMethod), delivery),
      byCustomerType: complete(Object.values(UserType), customer),
    };
  }

  private buildSeries(
    period: DatePeriod,
    interval: AnalyticsInterval,
    orderBuckets: OrderBucketRow[],
    customerBuckets: CustomerBucketRow[],
    financeBuckets: FinanceBucketRow[],
  ): AnalyticsSeriesPoint[] {
    const orders = new Map(orderBuckets.map((row) => [row.bucket, row]));
    const customers = new Map(
      customerBuckets.map((row) => [row.bucket, row.customers]),
    );
    const finance = new Map(financeBuckets.map((row) => [row.bucket, row]));

    return bucketKeys(period, interval).map((date) => {
      const row = orders.get(date);

      return {
        date,
        orders: row?.orders ?? 0,
        deliveredOrders: row?.deliveredOrders ?? 0,
        revenue: money(row?.revenue),
        newCustomers: customers.get(date) ?? 0,
        otherIncome: money(finance.get(date)?.income),
        expenses: money(finance.get(date)?.expenses),
      };
    });
  }
}
