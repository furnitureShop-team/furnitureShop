import { BadRequestException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { CategoriesModule } from '../src/categories/categories.module.js';
import { CategoriesService } from '../src/categories/categories.service.js';
import { BannersModule } from '../src/banners/banners.module.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/common/guards/roles.guard.js';
import { configureApp } from '../src/configure-app.js';
import { InventoryService } from '../src/inventory/inventory.service.js';
import type { CreateOrderDto } from '../src/orders/dto/create-order.dto.js';
import { OrdersModule } from '../src/orders/orders.module.js';
import { OrdersService } from '../src/orders/orders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ProductsModule } from '../src/products/products.module.js';
import { ConfigModule } from '@nestjs/config';

describe('Order and category business rules in PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orders: OrdersService;
  let categories: CategoriesService;

  let rootId: string;
  let childId: string;
  let grandchildId: string;
  let firstProductId: string;
  let secondProductId: string;
  let customerEmail: string;

  beforeAll(async () => {
    const adminGuard = { canActivate: () => true };
    const moduleFixture = await Test.createTestingModule({
      imports: [
        OrdersModule,
        CategoriesModule,
        ProductsModule,
        ConfigModule.forRoot({ isGlobal: true }),
        BannersModule,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(adminGuard)
      .overrideGuard(RolesGuard)
      .useValue(adminGuard)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    orders = app.get(OrdersService);
    categories = app.get(CategoriesService);
  });

  beforeEach(async () => {
    const marker = randomUUID();

    rootId = randomUUID();
    childId = randomUUID();
    grandchildId = randomUUID();
    firstProductId = randomUUID();
    secondProductId = randomUUID();
    customerEmail = `task050-${marker}@example.test`;

    await prisma.category.create({
      data: {
        id: rootId,
        name: 'Task 050 root',
        slug: `task050-root-${marker}`,
      },
    });

    await prisma.category.create({
      data: {
        id: childId,
        name: 'Task 050 child',
        slug: `task050-child-${marker}`,
        parentId: rootId,
      },
    });

    await prisma.category.create({
      data: {
        id: grandchildId,
        name: 'Task 050 grandchild',
        slug: `task050-grandchild-${marker}`,
        parentId: childId,
      },
    });

    await prisma.product.createMany({
      data: [
        {
          id: firstProductId,
          name: 'Task 050 first product',
          slug: `task050-first-${marker}`,
          categoryId: rootId,
          price: new Prisma.Decimal('0.10'),
          stock: 3,
          isActive: true,
          inventoryManaged: false,
        },
        {
          id: secondProductId,
          name: 'Task 050 second product',
          slug: `task050-second-${marker}`,
          categoryId: rootId,
          price: new Prisma.Decimal('0.20'),
          stock: 4,
          isActive: true,
          inventoryManaged: false,
        },
      ],
    });
  });

  afterEach(async () => {
    await prisma.$transaction([
      prisma.order.deleteMany({
        where: { customerEmail },
      }),
      prisma.product.deleteMany({
        where: {
          id: {
            in: [firstProductId, secondProductId],
          },
        },
      }),
      prisma.category.deleteMany({
        where: {
          id: {
            in: [rootId, childId, grandchildId],
          },
        },
      }),
    ]);
  });

  afterAll(async () => {
    await app?.close();
  });

  function createOrderDto(items: CreateOrderDto['items']): CreateOrderDto {
    return {
      customerName: 'Task 050 customer',
      customerPhone: '+996700123456',
      customerEmail,
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: 'PICKUP',
      items,
    };
  }

  it('persists the exact total and decrements both product stocks', async () => {
    const response = await request(app.getHttpServer())
      .post('/orders')
      .send(
        createOrderDto([
          { productId: firstProductId, quantity: 1 },
          { productId: secondProductId, quantity: 1 },
        ]),
      )
      .expect(201);

    const savedOrder = await prisma.order.findUniqueOrThrow({
      where: { id: response.body.id },
      include: { items: true },
    });

    const firstProduct = await prisma.product.findUniqueOrThrow({
      where: { id: firstProductId },
    });

    const secondProduct = await prisma.product.findUniqueOrThrow({
      where: { id: secondProductId },
    });

    expect(savedOrder.totalAmount.equals('0.30')).toBe(true);
    expect(savedOrder.items).toHaveLength(2);
    expect(firstProduct.stock).toBe(2);
    expect(secondProduct.stock).toBe(3);
  });

  it('leaves orders, items and stock untouched when an item fails the stock precheck', async () => {
    await expect(
      orders.create(
        createOrderDto([
          { productId: firstProductId, quantity: 1 },
          { productId: secondProductId, quantity: 5 },
        ]),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const firstProduct = await prisma.product.findUniqueOrThrow({
      where: { id: firstProductId },
    });

    const secondProduct = await prisma.product.findUniqueOrThrow({
      where: { id: secondProductId },
    });

    expect(firstProduct.stock).toBe(3);
    expect(secondProduct.stock).toBe(4);

    expect(
      await prisma.order.count({
        where: { customerEmail },
      }),
    ).toBe(0);

    expect(
      await prisma.orderItem.count({
        where: {
          productId: {
            in: [firstProductId, secondProductId],
          },
        },
      }),
    ).toBe(0);
  });

  it.each([1001, 99_999_999])(
    'rejects HTTP order quantity %d without changing stock',
    async (quantity) => {
      const response = await request(app.getHttpServer())
        .post('/orders')
        .send(createOrderDto([{ productId: firstProductId, quantity }]))
        .expect(400);

      expect(response.body.message).toEqual(
        expect.arrayContaining([
          expect.stringContaining('Quantity must not exceed 1000'),
        ]),
      );
      await expect(
        prisma.order.count({ where: { customerEmail } }),
      ).resolves.toBe(0);
      await expect(
        prisma.product.findUniqueOrThrow({ where: { id: firstProductId } }),
      ).resolves.toMatchObject({ stock: 3 });
    },
  );

  it('returns HTTP 400 when valid order quantities exceed Decimal(12,2) by one cent', async () => {
    await prisma.product.update({
      where: { id: firstProductId },
      data: { price: new Prisma.Decimal('99999999.99'), stock: 100 },
    });
    await prisma.product.update({
      where: { id: secondProductId },
      data: { price: new Prisma.Decimal('1.00') },
    });

    const response = await request(app.getHttpServer())
      .post('/orders')
      .send(
        createOrderDto([
          { productId: firstProductId, quantity: 100 },
          { productId: secondProductId, quantity: 1 },
        ]),
      )
      .expect(400);

    expect(response.body.message).toBe(
      'Order total must not exceed 9999999999.99',
    );
    await expect(
      prisma.order.count({ where: { customerEmail } }),
    ).resolves.toBe(0);
    await expect(
      prisma.orderItem.count({
        where: { productId: { in: [firstProductId, secondProductId] } },
      }),
    ).resolves.toBe(0);
    await expect(
      prisma.product.findUniqueOrThrow({ where: { id: firstProductId } }),
    ).resolves.toMatchObject({ stock: 100 });
    await expect(
      prisma.product.findUniqueOrThrow({ where: { id: secondProductId } }),
    ).resolves.toMatchObject({ stock: 4 });
  });

  it('rolls back orders, stock, movements and earlier reservations when a later reservation fails', async () => {
    const productIds = [firstProductId, secondProductId];
    await prisma.product.updateMany({
      where: { id: { in: productIds } },
      data: { inventoryManaged: true },
    });
    const warehouse = await prisma.warehouse.create({
      data: { code: randomUUID(), name: 'Task 158 warehouse' },
    });
    const unitIds = [randomUUID(), randomUUID()];
    const whereUnits = { id: { in: unitIds } };
    const whereMovements = { productUnitId: { in: unitIds } };
    const reserve = vi.spyOn(app.get(InventoryService), 'reserveForOrder');

    try {
      await prisma.productUnit.createMany({
        data: productIds.map((productId, index) => ({
          id: unitIds[index],
          barcode: unitIds[index],
          productId,
          warehouseId: warehouse.id,
        })),
      });
      const unitQuery = { where: whereUnits, orderBy: { id: 'asc' } } as const;
      const units = await prisma.productUnit.findMany(unitQuery);
      expect(units).toHaveLength(2);
      expect(units.every((unit) => unit.status === 'IN_STOCK')).toBe(true);

      const response = await request(app.getHttpServer())
        .post('/orders')
        .send(
          createOrderDto([
            { productId: firstProductId, quantity: 1 },
            { productId: secondProductId, quantity: 2 },
          ]),
        )
        .expect(400);

      expect(response.body.message).toBe(
        'Not enough individually tracked stock for this product',
      );
      expect(reserve.mock.calls.map(([, productId]) => productId)).toEqual(
        productIds,
      );
      await expect(reserve.mock.results[0].value).resolves.toBeUndefined();
      await expect(
        prisma.order.count({ where: { customerEmail } }),
      ).resolves.toBe(0);
      await expect(
        prisma.orderItem.count({ where: { productId: { in: productIds } } }),
      ).resolves.toBe(0);
      await expect(
        prisma.stockMovement.count({ where: whereMovements }),
      ).resolves.toBe(0);
      await expect(prisma.productUnit.findMany(unitQuery)).resolves.toEqual(
        units,
      );
      await expect(
        prisma.product.findUniqueOrThrow({ where: { id: firstProductId } }),
      ).resolves.toMatchObject({ stock: 3 });
      await expect(
        prisma.product.findUniqueOrThrow({ where: { id: secondProductId } }),
      ).resolves.toMatchObject({ stock: 4 });
    } finally {
      reserve.mockRestore();
      await prisma.$transaction([
        prisma.stockMovement.deleteMany({ where: whereMovements }),
        prisma.productUnit.deleteMany({ where: whereUnits }),
        prisma.warehouse.delete({ where: { id: warehouse.id } }),
      ]);
    }
  });

  it('allows only one of two concurrent orders to buy the last unit', async () => {
    await prisma.product.update({
      where: { id: firstProductId },
      data: { stock: 1 },
    });

    const dto = createOrderDto([{ productId: firstProductId, quantity: 1 }]);

    const results = await Promise.allSettled([
      orders.create(dto),
      orders.create(dto),
    ]);

    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);

    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);

    const rejected = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );

    expect(rejected?.reason).toBeInstanceOf(BadRequestException);

    const product = await prisma.product.findUniqueOrThrow({
      where: { id: firstProductId },
    });

    expect(product.stock).toBe(0);

    expect(
      await prisma.order.count({
        where: { customerEmail },
      }),
    ).toBe(1);

    expect(
      await prisma.orderItem.count({
        where: { productId: firstProductId },
      }),
    ).toBe(1);
  });

  it('rejects invalid PATCH requests without changing products, banners or categories', async () => {
    const productWhere = { id: firstProductId };
    const categoryWhere = { id: rootId };
    const product = await prisma.product.findUniqueOrThrow({
      where: productWhere,
    });
    const category = await prisma.category.findUniqueOrThrow({
      where: categoryWhere,
    });
    const banner = await prisma.banner.create({
      data: {
        title: 'Task 158 banner',
        image: 'https://example.com/banner.webp',
        isActive: true,
        sortOrder: 1,
      },
    });
    const bannerWhere = { id: banner.id };

    try {
      const server = app.getHttpServer();
      await request(server)
        .patch(`/products/${product.id}`)
        .send({ isNew: null, isHit: null, isSale: null })
        .expect(400);
      await request(server)
        .patch(`/banners/${banner.id}`)
        .send({ image: null, isActive: null, sortOrder: null })
        .expect(400);
      await request(server)
        .patch(`/banners/${banner.id}`)
        .send({ sortOrder: 2_147_483_648 })
        .expect(400);
      await request(server)
        .patch(`/categories/${category.id}`)
        .send({ segment: null })
        .expect(400);

      await expect(
        prisma.product.findUniqueOrThrow({ where: productWhere }),
      ).resolves.toEqual(product);
      await expect(
        prisma.banner.findUniqueOrThrow({ where: bannerWhere }),
      ).resolves.toEqual(banner);
      await expect(
        prisma.category.findUniqueOrThrow({ where: categoryWhere }),
      ).resolves.toEqual(category);
    } finally {
      await prisma.banner.delete({ where: bannerWhere });
    }
  });

  it('rejects a descendant as parent and preserves the category tree', async () => {
    await expect(
      categories.update(rootId, {
        parentId: grandchildId,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const root = await prisma.category.findUniqueOrThrow({
      where: { id: rootId },
    });

    const child = await prisma.category.findUniqueOrThrow({
      where: { id: childId },
    });

    const grandchild = await prisma.category.findUniqueOrThrow({
      where: { id: grandchildId },
    });

    expect(root.parentId).toBeNull();
    expect(child.parentId).toBe(rootId);
    expect(grandchild.parentId).toBe(childId);
  });

  it('persists parent unlinking when parentId is null', async () => {
    await categories.update(childId, {
      parentId: null,
    });

    const child = await prisma.category.findUniqueOrThrow({
      where: { id: childId },
    });

    const grandchild = await prisma.category.findUniqueOrThrow({
      where: { id: grandchildId },
    });

    expect(child.parentId).toBeNull();
    expect(grandchild.parentId).toBe(childId);
  });
});
