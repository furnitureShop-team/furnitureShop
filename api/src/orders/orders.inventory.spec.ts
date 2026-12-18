import { ConflictException } from '@nestjs/common';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { OrdersService } from './orders.service.js';
import {
  DeliveryFeeStatus,
  OrderStatus,
  Prisma,
  Role,
  StockMovementType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../inventory/inventory.service.js';
import type { OrderWithItems } from './orders.mapper.js';

function createUpdatedOrder(
  status: OrderStatus,
  quantity: number,
): OrderWithItems {
  const date = new Date('2026-11-05T00:00:00.000Z');
  const unitPrice = new Prisma.Decimal('10.00');

  return {
    id: 'order-1',
    status,
    paymentMethod: 'CASH_ON_DELIVERY',
    deliveryMethod: 'PICKUP',
    deliveryFeeStatus: DeliveryFeeStatus.CONFIRMED,
    userId: null,
    customerName: 'Test customer',
    customerPhone: '+996700123456',
    customerEmail: null,
    userType: 'INDIVIDUAL',
    companyName: null,
    inn: null,
    okpo: null,
    deliveryAddress: null,
    comment: null,
    totalAmount: unitPrice.mul(quantity),
    deliveryFee: new Prisma.Decimal('0.00'),
    currency: 'KGS',
    createdAt: date,
    updatedAt: date,
    items: [
      {
        id: 'order-item-1',
        orderId: 'order-1',
        productId: 'product-1',
        productName: 'Chair',
        productSlug: 'chair',
        unitPrice,
        quantity,
        createdAt: date,
      },
    ],
  };
}

describe('OrdersService warehouse inventory integration', () => {
  let service: OrdersService;
  let prisma: any;
  let inventory: any;
  let tx: any;

  beforeEach(() => {
    tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      product: {
        findMany: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      order: {
        create: vi.fn(),
        findUnique: vi.fn(),
        update: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    prisma = {
      order: { findUnique: vi.fn() },
      $transaction: vi.fn((operation: any) => operation(tx)),
    };
    inventory = {
      reserveForOrder: vi.fn(),
      restoreCanceledOrder: vi.fn(),
      sellReservedOrderUnits: vi.fn(),
    };
    service = new OrdersService(
      prisma as PrismaService,
      inventory as unknown as InventoryService,
    );
  });

  it('reserves physical units in the same transaction that creates a tracked order', async () => {
    tx.product.findMany.mockResolvedValue([
      {
        id: 'product-1',
        name: 'Chair',
        slug: 'chair',
        price: new Prisma.Decimal(10),
        stock: 2,
        isActive: true,
        inventoryManaged: true,
      },
    ]);
    tx.order.create.mockResolvedValue({ id: 'order-1' });

    await service.create(
      {
        customerName: 'Customer',
        customerPhone: '123',
        paymentMethod: 'CASH_ON_DELIVERY',
        deliveryMethod: 'PICKUP',
        items: [{ productId: 'product-1', quantity: 2 }],
      } as any,
      { id: 'customer-1', role: Role.USER },
    );

    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.product.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['product-1'] }, isActive: true },
    });
    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'product-1', isActive: true, stock: { gte: 2 } },
      data: { stock: { decrement: 2 } },
    });
    expect(inventory.reserveForOrder).toHaveBeenCalledWith(
      tx,
      'product-1',
      2,
      'order-1',
      'customer-1',
    );
  });

  it('keeps legacy aggregate-stock orders on the existing path', async () => {
    tx.product.findMany.mockResolvedValue([
      {
        id: 'product-1',
        name: 'Chair',
        slug: 'chair',
        price: new Prisma.Decimal(10),
        stock: 1,
        isActive: true,
        inventoryManaged: false,
      },
    ]);
    tx.order.create.mockResolvedValue({ id: 'order-1' });

    await service.create({
      customerName: 'Customer',
      customerPhone: '123',
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: 'PICKUP',
      items: [{ productId: 'product-1', quantity: 1 }],
    } as any);

    expect(inventory.reserveForOrder).not.toHaveBeenCalled();
    expect(tx.product.updateMany).toHaveBeenCalledOnce();
  });

  it('rejects the entire order when one item is inactive, without any writes', async () => {
    const activeProduct = {
      id: 'product-1',
      name: 'Chair',
      slug: 'chair',
      price: new Prisma.Decimal(10),
      isActive: true,
      inventoryManaged: true,
      stock: 2,
    };
    const inactiveProduct = {
      ...activeProduct,
      id: 'product-2',
      name: 'Inactive table',
      slug: 'inactive-table',
      isActive: false,
    };
    let productsReturnedByMock: (typeof activeProduct)[] = [];

    tx.product.findMany.mockImplementation(
      async ({
        where,
      }: {
        where: { id: { in: string[] }; isActive?: boolean };
      }) => {
        productsReturnedByMock = [activeProduct, inactiveProduct].filter(
          (product) =>
            where.id.in.includes(product.id) &&
            (where.isActive !== true || product.isActive),
        );

        return productsReturnedByMock;
      },
    );

    const createOrder = service.create({
      customerName: 'Test customer',
      customerPhone: '+996700123456',
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: 'PICKUP',
      items: [
        { productId: 'product-1', quantity: 1 },
        { productId: 'product-2', quantity: 1 },
      ],
    });

    await expect(createOrder).rejects.toBeInstanceOf(ResourceNotFoundException);
    await expect(createOrder).rejects.toMatchObject({ status: 404 });
    expect(tx.product.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: ['product-1', 'product-2'] },
        isActive: true,
      },
    });
    expect(tx.order.create).not.toHaveBeenCalled();
    expect(tx.product.updateMany).not.toHaveBeenCalled();
    expect(inventory.reserveForOrder).not.toHaveBeenCalled();
    expect(productsReturnedByMock).toEqual([activeProduct]);
  });

  it('rejects a soft-deleted product (isActive=false) before any writes', async () => {
    const deletedProduct = {
      id: 'product-3',
      name: 'Deleted desk',
      slug: 'deleted-desk',
      price: new Prisma.Decimal(10),
      isActive: false,
      inventoryManaged: true,
      stock: 2,
    };
    tx.product.findMany.mockImplementation(
      async ({
        where,
      }: {
        where: { id: { in: string[] }; isActive?: boolean };
      }) =>
        where.id.in.includes(deletedProduct.id) && where.isActive !== true
          ? [deletedProduct]
          : [],
    );

    const createOrder = service.create({
      customerName: 'Test customer',
      customerPhone: '+996700123456',
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: 'PICKUP',
      items: [{ productId: 'product-3', quantity: 1 }],
    });

    await expect(createOrder).rejects.toBeInstanceOf(ResourceNotFoundException);
    await expect(createOrder).rejects.toMatchObject({ status: 404 });
    expect(tx.product.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['product-3'] }, isActive: true },
    });
    expect(tx.order.create).not.toHaveBeenCalled();
    expect(tx.product.updateMany).not.toHaveBeenCalled();
    expect(inventory.reserveForOrder).not.toHaveBeenCalled();
  });

  it('rejects an order with a non-existent product before any writes', async () => {
    tx.product.findMany.mockResolvedValue([]);

    const createOrder = service.create({
      customerName: 'Test customer',
      customerPhone: '+996700123456',
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: 'PICKUP',
      items: [{ productId: 'missing-product', quantity: 1 }],
    });

    await expect(createOrder).rejects.toBeInstanceOf(ResourceNotFoundException);
    await expect(createOrder).rejects.toMatchObject({ status: 404 });
    expect(tx.product.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['missing-product'] }, isActive: true },
    });
    expect(tx.order.create).not.toHaveBeenCalled();
    expect(tx.product.updateMany).not.toHaveBeenCalled();
    expect(inventory.reserveForOrder).not.toHaveBeenCalled();
  });

  it('allows an order after a soft-deleted product has been restored', async () => {
    tx.product.findMany.mockResolvedValue([
      {
        id: 'product-1',
        name: 'Chair',
        slug: 'chair',
        price: new Prisma.Decimal(10),
        stock: 1,
        isActive: true,
        inventoryManaged: false,
      },
    ]);
    tx.order.create.mockResolvedValue({ id: 'order-1' });

    await service.create({
      customerName: 'Customer',
      customerPhone: '123',
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: 'PICKUP',
      items: [{ productId: 'product-1', quantity: 1 }],
    } as any);

    expect(tx.order.create).toHaveBeenCalledOnce();
    expect(tx.product.updateMany).toHaveBeenCalledOnce();
  });

  it('restores reserved units atomically when an order is cancelled', async () => {
    tx.order.findUnique
      .mockResolvedValueOnce({
        id: 'order-1',
        status: OrderStatus.NEW,
        items: [{ productId: 'product-1', quantity: 2 }],
      })
      .mockResolvedValueOnce(createUpdatedOrder(OrderStatus.CANCELED, 2));

    tx.order.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.updateStatus(
      'order-1',
      { status: OrderStatus.CANCELED },
      'manager-1',
    );

    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        status: OrderStatus.NEW,
      },
      data: {
        status: OrderStatus.CANCELED,
      },
    });

    expect(inventory.restoreCanceledOrder).toHaveBeenCalledWith(
      tx,
      'order-1',
      [{ productId: 'product-1', quantity: 2 }],
      'manager-1',
    );

    expect(result).toMatchObject({
      id: 'order-1',
      status: OrderStatus.CANCELED,
      totalAmount: '20',
      deliveryFee: '0',
      items: [
        {
          productId: 'product-1',
          unitPrice: '10',
          quantity: 2,
        },
      ],
      availableTransitions: [],
    });
  });

  it('marks reserved units sold in the delivered-order transaction', async () => {
    tx.order.findUnique
      .mockResolvedValueOnce({
        id: 'order-1',
        status: OrderStatus.PROCESSING,
        items: [{ productId: 'product-1', quantity: 1 }],
      })
      .mockResolvedValueOnce(createUpdatedOrder(OrderStatus.DELIVERED, 1));

    tx.order.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.updateStatus(
      'order-1',
      { status: OrderStatus.DELIVERED },
      'manager-1',
    );

    expect(tx.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        status: OrderStatus.PROCESSING,
      },
      data: {
        status: OrderStatus.DELIVERED,
      },
    });

    expect(inventory.sellReservedOrderUnits).toHaveBeenCalledWith(
      tx,
      'order-1',
      [{ productId: 'product-1', quantity: 1 }],
      'manager-1',
    );

    expect(result).toMatchObject({
      id: 'order-1',
      status: OrderStatus.DELIVERED,
      totalAmount: '10',
      deliveryFee: '0',
      items: [
        {
          productId: 'product-1',
          unitPrice: '10',
          quantity: 1,
        },
      ],
      availableTransitions: [],
    });
  });

  it('should throw ConflictException on invalid transition (DELIVERED -> CANCELED)', async () => {
    tx.order.findUnique.mockResolvedValue({
      id: 'order-1',
      status: OrderStatus.DELIVERED,
      items: [{ productId: 'product-1', quantity: 2 }],
    });

    await expect(
      service.updateStatus('order-1', { status: OrderStatus.CANCELED } as any),
    ).rejects.toThrow(ConflictException);

    expect(tx.order.updateMany).not.toHaveBeenCalled();
    expect(inventory.restoreCanceledOrder).not.toHaveBeenCalled();
  });

  it('restores an old order once without creating more units on repeated cancellation', async () => {
    let status: OrderStatus = OrderStatus.PROCESSING;
    tx.order.findUnique.mockImplementation(async () =>
      createUpdatedOrder(status, 2),
    );
    tx.order.updateMany.mockImplementation(
      async ({ data }: { data: { status: OrderStatus } }) => {
        status = data.status;
        return { count: 1 };
      },
    );

    tx.product.findUnique = vi.fn().mockResolvedValue({
      id: 'product-1',
      inventoryManaged: true,
    });
    tx.product.update = vi.fn().mockResolvedValue({});
    tx.warehouse = {
      findFirst: vi.fn().mockResolvedValue({ id: 'warehouse-1' }),
    };
    const createUnits = vi.fn(
      async ({ data }: { data: Prisma.ProductUnitCreateManyInput[] }) => ({
        count: data.length,
      }),
    );
    tx.productUnit = {
      findMany: vi.fn().mockResolvedValue([]),
      createMany: createUnits,
    };
    tx.stockMovement = {
      createMany: vi.fn().mockResolvedValue({ count: 2 }),
    };

    const prismaService = prisma as PrismaService;
    const orders = new OrdersService(
      prismaService,
      new InventoryService(prismaService),
    );
    const cancel = () =>
      orders.updateStatus('order-1', { status: OrderStatus.CANCELED });

    await expect(cancel()).resolves.toMatchObject({
      status: OrderStatus.CANCELED,
    });
    await expect(cancel()).rejects.toBeInstanceOf(ConflictException);

    expect(tx.order.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'order-1', status: OrderStatus.PROCESSING },
      data: { status: OrderStatus.CANCELED },
    });
    expect(tx.product.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'product-1' },
      data: { stock: { increment: 2 } },
    });

    expect(createUnits).toHaveBeenCalledOnce();
    const [{ data: units }] = createUnits.mock.calls[0];
    expect(units).toHaveLength(2);
    expect(new Set(units.map(({ id }) => id)).size).toBe(2);

    expect(tx.stockMovement.createMany).toHaveBeenCalledExactlyOnceWith({
      data: units.map(({ id }) =>
        expect.objectContaining({
          productUnitId: id,
          type: StockMovementType.RELEASED,
          orderId: 'order-1',
        }),
      ),
    });
  });

  it('should NOT restore stock twice under concurrent cancellation attempts (race condition guard)', async () => {
    tx.order.findUnique.mockResolvedValue({
      id: 'order-1',
      status: OrderStatus.NEW,
      items: [{ productId: 'product-1', quantity: 2 }],
    });
    tx.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.updateStatus('order-1', { status: OrderStatus.CANCELED } as any),
    ).rejects.toThrow(ConflictException);

    expect(inventory.restoreCanceledOrder).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException if order does not exist', async () => {
    tx.order.findUnique.mockResolvedValue(null);

    await expect(
      service.updateStatus('non-existent', {
        status: OrderStatus.CANCELED,
      } as any),
    ).rejects.toThrow();
  });

  describe('InventoryService.restoreCanceledOrder idempotency (Task-140 [B-14])', () => {
    it('does not increment stock or create duplicate units when order release movement already exists', async () => {
      const realInventory = new InventoryService({} as PrismaService);
      const localTx: any = {
        $queryRaw: vi
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([{ productId: 'product-1' }]),
        stockMovement: { createMany: vi.fn() },
        product: {
          findUnique: vi.fn(),
          update: vi.fn(),
        },
        productUnit: {
          findMany: vi.fn(),
          updateMany: vi.fn(),
          createMany: vi.fn(),
        },
      };

      await realInventory.restoreCanceledOrder(
        localTx,
        'order-1',
        [{ productId: 'product-1', quantity: 2 }],
        'manager-1',
      );

      expect(localTx.$queryRaw).toHaveBeenCalledTimes(2);
      expect(localTx.$queryRaw.mock.calls[1][0].values).toEqual([
        'order-1',
        StockMovementType.RELEASED,
        'product-1',
      ]);
      expect(localTx.product.update).not.toHaveBeenCalled();
      expect(localTx.productUnit.createMany).not.toHaveBeenCalled();
      expect(localTx.stockMovement.createMany).not.toHaveBeenCalled();
    });
  });
});
