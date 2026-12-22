import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OrderStatus, Prisma, Role } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AnalyticsModule } from '../src/analytics/analytics.module.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/common/guards/roles.guard.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Data lives in March 2031 so other suites that create orders "now" do not
// change the numbers. Times are chosen around midnight in Asia/Bishkek (UTC+6).
describe('Analytics report in PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const tag = `task197-${randomUUID()}`;
  const categoryId = randomUUID();
  const sofaId = randomUUID();
  const wardrobeId = randomUUID();
  const orderIds: string[] = [];
  const userIds: string[] = [];

  const createOrder = async (
    status: OrderStatus,
    createdAt: string,
    items: {
      productId: string | null;
      productName: string;
      unitPrice: string;
      quantity: number;
    }[],
  ) => {
    const total = items.reduce(
      (sum, item) =>
        sum.plus(new Prisma.Decimal(item.unitPrice).mul(item.quantity)),
      new Prisma.Decimal(0),
    );
    const order = await prisma.order.create({
      data: {
        status,
        createdAt: new Date(createdAt),
        customerName: tag,
        customerPhone: '+996700000197',
        paymentMethod: 'CASH_ON_DELIVERY',
        deliveryMethod: 'PICKUP',
        totalAmount: total,
        items: {
          create: items.map((item) => ({
            ...item,
            productSlug: `${tag}-${item.productName}`,
            unitPrice: new Prisma.Decimal(item.unitPrice),
          })),
        },
      },
    });
    orderIds.push(order.id);
  };

  const createUser = async (role: Role, createdAt: string) => {
    const id = randomUUID();
    await prisma.user.create({
      data: {
        id,
        role,
        createdAt: new Date(createdAt),
        email: `${tag}-${id}@example.test`,
        username: `${tag}-${id}`,
        password: 'not-a-real-hash',
      },
    });
    userIds.push(id);
  };

  beforeAll(async () => {
    const guard = { canActivate: () => true };
    const moduleFixture = await Test.createTestingModule({
      imports: [AnalyticsModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(guard)
      .overrideGuard(RolesGuard)
      .useValue(guard)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    await prisma.category.create({
      data: { id: categoryId, name: tag, slug: tag },
    });
    await prisma.product.createMany({
      data: [
        {
          id: sofaId,
          name: 'Диван',
          nameEn: 'Sofa',
          slug: `${tag}-sofa`,
          categoryId,
          price: new Prisma.Decimal('1000'),
          stock: 1,
        },
        {
          id: wardrobeId,
          name: 'Шкаф',
          slug: `${tag}-wardrobe`,
          categoryId,
          price: new Prisma.Decimal('1500'),
          stock: 50,
        },
      ],
    });

    const sofa = { productId: sofaId, productName: 'sofa', unitPrice: '1000' };
    const wardrobe = {
      productId: wardrobeId,
      productName: 'wardrobe',
      unitPrice: '1500',
    };

    // 2031-03-01 23:30 in Bishkek
    await createOrder(OrderStatus.DELIVERED, '2031-03-01T17:30:00Z', [
      { ...sofa, quantity: 1 },
    ]);
    // 2031-03-02 00:30 in Bishkek: the next store day
    await createOrder(OrderStatus.DELIVERED, '2031-03-01T18:30:00Z', [
      { ...sofa, quantity: 1 },
      { ...wardrobe, quantity: 2 },
    ]);
    await createOrder(OrderStatus.NEW, '2031-03-02T06:00:00Z', [
      { ...wardrobe, quantity: 1 },
    ]);
    await createOrder(OrderStatus.CANCELED, '2031-03-03T06:00:00Z', [
      { ...sofa, quantity: 1 },
    ]);
    // An item of a deleted product keeps the name from the order.
    await createOrder(OrderStatus.DELIVERED, '2031-03-03T06:00:00Z', [
      {
        productId: null,
        productName: 'Old lamp',
        unitPrice: '100',
        quantity: 4,
      },
    ]);
    // Previous period (2031-02-26 .. 2031-02-28)
    await createOrder(OrderStatus.DELIVERED, '2031-02-27T06:00:00Z', [
      { ...wardrobe, quantity: 1 },
    ]);

    await createUser(Role.USER, '2031-03-02T10:00:00Z');
    await createUser(Role.USER, '2031-03-02T11:00:00Z');
    await createUser(Role.MANAGER, '2031-03-02T12:00:00Z');
  });

  afterAll(async () => {
    try {
      await prisma?.order.deleteMany({ where: { id: { in: orderIds } } });
      await prisma?.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma?.product.deleteMany({
        where: { id: { in: [sofaId, wardrobeId] } },
      });
      await prisma?.category.deleteMany({ where: { id: categoryId } });
    } finally {
      await app?.close();
    }
  });

  it('groups days in the store time zone and compares with the previous period', async () => {
    const response = await request(app.getHttpServer())
      .get('/analytics/overview')
      .query({ from: '2031-03-01', to: '2031-03-03' })
      .expect(200);

    expect(response.body.period).toEqual({
      from: '2031-03-01',
      to: '2031-03-03',
      days: 3,
      interval: 'day',
      timeZone: 'Asia/Bishkek',
    });
    expect(response.body.series).toEqual([
      {
        date: '2031-03-01',
        orders: 1,
        deliveredOrders: 1,
        revenue: '1000.00',
        newCustomers: 0,
        otherIncome: '0.00',
        expenses: '0.00',
      },
      {
        date: '2031-03-02',
        orders: 2,
        deliveredOrders: 1,
        revenue: '4000.00',
        newCustomers: 2,
        otherIncome: '0.00',
        expenses: '0.00',
      },
      {
        date: '2031-03-03',
        orders: 2,
        deliveredOrders: 1,
        revenue: '400.00',
        newCustomers: 0,
        otherIncome: '0.00',
        expenses: '0.00',
      },
    ]);
    expect(response.body.totals.current).toEqual({
      revenue: '5400.00',
      orders: 5,
      deliveredOrders: 3,
      canceledOrders: 1,
      averageOrderValue: '1800.00',
      itemsSold: 8,
      newCustomers: 2,
      otherIncome: '0.00',
      expenses: '0.00',
      netProfit: '5400.00',
      // No support chats in this isolated period.
      supportConversations: 0,
      supportUnanswered: 0,
      supportAverageResponseSeconds: null,
    });
    expect(response.body.totals.previous).toMatchObject({
      revenue: '1500.00',
      orders: 1,
      deliveredOrders: 1,
    });
    expect(response.body.ordersByStatus).toEqual([
      { status: 'NEW', count: 1 },
      { status: 'PROCESSING', count: 0 },
      { status: 'DELIVERED', count: 3 },
      { status: 'CANCELED', count: 1 },
    ]);
  });

  it('ranks delivered products by revenue and by quantity', async () => {
    const response = await request(app.getHttpServer())
      .get('/analytics/top-products')
      .query({ from: '2031-03-01', to: '2031-03-03', locale: 'en' })
      .expect(200);

    expect(response.body.byRevenue).toEqual([
      {
        productId: wardrobeId,
        name: 'Шкаф',
        slug: `${tag}-wardrobe`,
        quantity: 2,
        revenue: '3000.00',
      },
      {
        productId: sofaId,
        name: 'Sofa',
        slug: `${tag}-sofa`,
        quantity: 2,
        revenue: '2000.00',
      },
      {
        productId: null,
        name: 'Old lamp',
        slug: `${tag}-Old lamp`,
        quantity: 4,
        revenue: '400.00',
      },
    ]);
    expect(
      response.body.byQuantity.map((product: { name: string }) => product.name),
    ).toEqual(['Old lamp', 'Шкаф', 'Sofa']);
  });

  it('groups weeks from Monday', async () => {
    const response = await request(app.getHttpServer())
      .get('/analytics/overview')
      .query({ from: '2031-03-01', to: '2031-03-03', interval: 'week' })
      .expect(200);

    expect(
      response.body.series.map(
        (point: { date: string; orders: number; revenue: string }) => [
          point.date,
          point.orders,
          point.revenue,
        ],
      ),
    ).toEqual([
      ['2031-02-24', 3, '5000.00'],
      ['2031-03-03', 2, '400.00'],
    ]);
  });

  it('lists low-stock products and validates the period', async () => {
    const lowStock = await request(app.getHttpServer())
      .get('/analytics/low-stock')
      .query({ threshold: 1000 })
      .expect(200);

    expect(lowStock.body.threshold).toBe(1000);
    expect(lowStock.body.total).toBeGreaterThanOrEqual(2);
    for (const product of lowStock.body.items) {
      expect(product.stock).toBeLessThanOrEqual(1000);
    }

    await request(app.getHttpServer())
      .get('/analytics/overview')
      .query({ from: '2031-03-03', to: '2031-03-01' })
      .expect(400);
    await request(app.getHttpServer())
      .get('/analytics/top-products')
      .query({ from: '2030-01-01', to: '2031-03-01' })
      .expect(400);
    await request(app.getHttpServer())
      .get('/analytics/overview')
      .query({ from: '2031-03-01' })
      .expect(400);
    await request(app.getHttpServer())
      .get('/analytics/overview')
      .query({ from: '2031-03-01', to: '2031-03-03', locale: 'en' })
      .expect(400);
  });
});
