import {
  BadRequestException,
  ConflictException,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  OrderStatus,
  Prisma,
  ProductUnitStatus,
  StockMovementType,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CreateOrderDto } from '../src/orders/dto/create-order.dto.js';
import { OrdersModule } from '../src/orders/orders.module.js';
import { OrdersService } from '../src/orders/orders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Order status transitions in PostgreSQL (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orders: OrdersService;
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  const warehouseIds: string[] = [];
  const orderIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [OrdersModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
    orders = app.get(OrdersService);
  });

  afterEach(async () => {
    const movementFilters: Prisma.StockMovementWhereInput[] = [];
    if (orderIds.length) movementFilters.push({ orderId: { in: orderIds } });
    if (productIds.length) {
      movementFilters.push({ productUnit: { productId: { in: productIds } } });
    }
    if (movementFilters.length) {
      await prisma.stockMovement.deleteMany({ where: { OR: movementFilters } });
    }
    if (productIds.length) {
      await prisma.productUnit.deleteMany({
        where: { productId: { in: productIds } },
      });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({
        where: { id: { in: categoryIds } },
      });
    }
    if (warehouseIds.length) {
      await prisma.warehouse.deleteMany({
        where: { id: { in: warehouseIds } },
      });
    }

    productIds.length = 0;
    categoryIds.length = 0;
    warehouseIds.length = 0;
    orderIds.length = 0;
  });

  afterAll(async () => {
    await app?.close();
  });

  async function createProduct({
    inventoryManaged = false,
    stock = 3,
  }: { inventoryManaged?: boolean; stock?: number } = {}) {
    const id = randomUUID();
    const categoryId = randomUUID();
    productIds.push(id);
    categoryIds.push(categoryId);

    await prisma.category.create({
      data: {
        id: categoryId,
        name: 'Task 140 category',
        slug: `task140-${randomUUID()}`,
      },
    });
    await prisma.product.create({
      data: {
        id,
        name: 'Task 140 product',
        slug: `task140-${randomUUID()}`,
        categoryId,
        price: new Prisma.Decimal('100.00'),
        stock,
        inventoryManaged,
      },
    });

    return id;
  }

  async function createPrimaryWarehouse() {
    const id = randomUUID();
    warehouseIds.push(id);
    await prisma.warehouse.create({
      data: {
        id,
        code: `T140-${randomUUID().slice(0, 8)}`,
        name: 'Task 140 test warehouse',
        isPrimary: true,
        isActive: true,
      },
    });
    return id;
  }

  async function createUnits(
    productId: string,
    warehouseId: string,
    quantity: number,
    status: ProductUnitStatus = ProductUnitStatus.IN_STOCK,
    reservedOrderId?: string,
  ) {
    await prisma.productUnit.createMany({
      data: Array.from({ length: quantity }, () => ({
        barcode: `T140-${randomUUID().replaceAll('-', '').toUpperCase()}`,
        productId,
        warehouseId,
        status,
        reservedOrderId,
      })),
    });
  }

  async function createOrder(productId: string, quantity: number) {
    const order = await orders.create({
      customerName: 'Task 140 test customer',
      customerPhone: '+996700000140',
      customerEmail: `task140-${randomUUID()}@example.test`,
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: 'PICKUP',
      items: [{ productId, quantity }],
    } satisfies CreateOrderDto);
    orderIds.push(order.id);
    return order;
  }

  it('rejects DELIVERED -> CANCELED without changing stock, units, or movements', async () => {
    const productId = await createProduct({ inventoryManaged: true, stock: 2 });
    const warehouseId = await createPrimaryWarehouse();
    await createUnits(productId, warehouseId, 2);
    const order = await createOrder(productId, 1);

    await orders.updateStatus(order.id, { status: OrderStatus.PROCESSING });
    await orders.updateStatus(order.id, { status: OrderStatus.DELIVERED });

    const stockBefore = await prisma.product.findUniqueOrThrow({
      where: { id: productId },
      select: { stock: true },
    });
    const unitsBefore = await prisma.productUnit.findMany({
      where: { productId },
      orderBy: { barcode: 'asc' },
      select: { barcode: true, status: true, reservedOrderId: true },
    });
    const movementsBefore = await prisma.stockMovement.count({
      where: { orderId: order.id },
    });

    await expect(
      orders.updateStatus(order.id, { status: OrderStatus.CANCELED }),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { status: true },
      }),
    ).resolves.toEqual({ status: OrderStatus.DELIVERED });
    await expect(
      prisma.product.findUniqueOrThrow({
        where: { id: productId },
        select: { stock: true },
      }),
    ).resolves.toEqual(stockBefore);
    await expect(
      prisma.productUnit.findMany({
        where: { productId },
        orderBy: { barcode: 'asc' },
        select: { barcode: true, status: true, reservedOrderId: true },
      }),
    ).resolves.toEqual(unitsBefore);
    await expect(
      prisma.stockMovement.count({ where: { orderId: order.id } }),
    ).resolves.toBe(movementsBefore);
  });

  it('restores an old order once under concurrent cancellation requests', async () => {
    const productId = await createProduct({ stock: 3 });
    const warehouseId = await createPrimaryWarehouse();
    const order = await createOrder(productId, 2);

    await prisma.product.update({
      where: { id: productId },
      data: { inventoryManaged: true },
    });

    const results = await Promise.allSettled([
      orders.updateStatus(order.id, { status: OrderStatus.CANCELED }),
      orders.updateStatus(order.id, { status: OrderStatus.CANCELED }),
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
    expect(rejected?.reason).toBeInstanceOf(ConflictException);

    const product = await prisma.product.findUniqueOrThrow({
      where: { id: productId },
      select: { stock: true },
    });
    const units = await prisma.productUnit.findMany({
      where: { productId },
      select: { barcode: true, status: true },
    });
    const releasedMovements = await prisma.stockMovement.findMany({
      where: { orderId: order.id, type: StockMovementType.RELEASED },
      select: { productUnitId: true },
    });

    expect(product.stock).toBe(3);
    expect(units).toHaveLength(2);
    expect(new Set(units.map((unit) => unit.barcode)).size).toBe(2);
    expect(
      units.every((unit) => unit.status === ProductUnitStatus.IN_STOCK),
    ).toBe(true);
    expect(releasedMovements).toHaveLength(2);
    expect(
      new Set(releasedMovements.map((movement) => movement.productUnitId)).size,
    ).toBe(2);

    await expect(
      orders.updateStatus(order.id, { status: OrderStatus.CANCELED }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.productUnit.count({ where: { productId } })).toBe(2);
    expect(
      await prisma.stockMovement.count({
        where: { orderId: order.id, type: StockMovementType.RELEASED },
      }),
    ).toBe(2);

    expect(await prisma.warehouse.count({ where: { id: warehouseId } })).toBe(
      1,
    );
  });

  it('rolls back the status and inventory when restoration fails', async () => {
    const productId = await createProduct({ inventoryManaged: true, stock: 2 });
    const warehouseId = await createPrimaryWarehouse();
    await createUnits(productId, warehouseId, 1);
    const order = await createOrder(productId, 1);
    await createUnits(
      productId,
      warehouseId,
      1,
      ProductUnitStatus.RESERVED,
      order.id,
    );

    await expect(
      orders.updateStatus(order.id, { status: OrderStatus.CANCELED }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { status: true },
      }),
    ).resolves.toEqual({ status: OrderStatus.NEW });
    await expect(
      prisma.product.findUniqueOrThrow({
        where: { id: productId },
        select: { stock: true },
      }),
    ).resolves.toEqual({ stock: 1 });
    await expect(
      prisma.productUnit.findMany({
        where: { productId },
        select: { status: true, reservedOrderId: true },
      }),
    ).resolves.toEqual([
      { status: ProductUnitStatus.RESERVED, reservedOrderId: order.id },
      { status: ProductUnitStatus.RESERVED, reservedOrderId: order.id },
    ]);
    expect(
      await prisma.stockMovement.count({
        where: { orderId: order.id, type: StockMovementType.RELEASED },
      }),
    ).toBe(0);
  });
});
