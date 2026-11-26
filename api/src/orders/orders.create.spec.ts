import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateOrderDto } from './dto/create-order.dto.js';
import { OrdersService } from './orders.service.js';

function createDependencies() {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    product: {
      findMany: vi.fn().mockResolvedValue([
        {
          id: 'product-a',
          name: 'Chair',
          slug: 'chair',
          price: new Prisma.Decimal('0.10'),
          stock: 5,
          isActive: true,
          inventoryManaged: false,
        },
        {
          id: 'product-b',
          name: 'Table',
          slug: 'table',
          price: new Prisma.Decimal('0.20'),
          stock: 5,
          isActive: true,
          inventoryManaged: false,
        },
      ]),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    order: {
      create: vi
        .fn<(args: Prisma.OrderCreateArgs) => Promise<{ id: string }>>()
        .mockResolvedValue({ id: 'order-1' }),
    },
  };

  const prisma = {
    $transaction: vi.fn(
      async (operation: (client: typeof tx) => Promise<unknown>) =>
        operation(tx),
    ),
  };

  const inventory = {
    reserveForOrder: vi.fn().mockResolvedValue(undefined),
  };

  const service = new OrdersService(
    prisma as unknown as PrismaService,
    inventory as unknown as InventoryService,
  );

  return { tx, prisma, inventory, service };
}

function createOrderDto(
  items: CreateOrderDto['items'] = [
    { productId: 'product-a', quantity: 1 },
    { productId: 'product-b', quantity: 1 },
  ],
): CreateOrderDto {
  return {
    customerName: 'Test customer',
    customerPhone: '+996700123456',
    paymentMethod: 'CASH_ON_DELIVERY',
    deliveryMethod: 'PICKUP',
    items,
  };
}

describe('OrdersService.create business rules', () => {
  let dependencies: ReturnType<typeof createDependencies>;

  beforeEach(() => {
    dependencies = createDependencies();
  });

  it('stores the courier delivery method and address', async () => {
    const { service, tx } = dependencies;

    await service.create({
      ...createOrderDto(),
      deliveryMethod: 'COURIER',
      deliveryAddress: 'Bishkek, 10 Kievskaya',
    });

    const [query] = tx.order.create.mock.calls[0]!;

    expect(query.data.deliveryMethod).toBe('COURIER');
    expect(query.data.deliveryAddress).toBe('Bishkek, 10 Kievskaya');
  });

  it('rejects courier delivery when the address is missing', async () => {
    const { service, prisma } = dependencies;

    await expect(
      service.create({
        ...createOrderDto(),
        deliveryMethod: 'COURIER',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a delivery address for pickup', async () => {
    const { service, prisma } = dependencies;

    await expect(
      service.create({
        ...createOrderDto(),
        deliveryMethod: 'PICKUP',
        deliveryAddress: 'Bishkek, 10 Kievskaya',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('calculates the exact total with Prisma.Decimal', async () => {
    const { service, tx } = dependencies;

    const result = await service.create(createOrderDto());

    expect(result).toEqual({ id: 'order-1' });
    expect(tx.order.create).toHaveBeenCalledOnce();

    const [query] = tx.order.create.mock.calls[0]!;
    const total = query.data.totalAmount as Prisma.Decimal;

    expect(total).toBeInstanceOf(Prisma.Decimal);
    expect(total.equals(new Prisma.Decimal('0.30'))).toBe(true);

    expect(query.data.items).toEqual({
      create: [
        {
          productId: 'product-a',
          productName: 'Chair',
          productSlug: 'chair',
          unitPrice: new Prisma.Decimal('0.10'),
          quantity: 1,
        },
        {
          productId: 'product-b',
          productName: 'Table',
          productSlug: 'table',
          unitPrice: new Prisma.Decimal('0.20'),
          quantity: 1,
        },
      ],
    });
  });

  it('uses conditional stock decrements inside the transaction', async () => {
    const { service, prisma, tx, inventory } = dependencies;

    await service.create(
      createOrderDto([
        { productId: 'product-a', quantity: 2 },
        { productId: 'product-b', quantity: 1 },
      ]),
    );

    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(tx.product.updateMany).toHaveBeenCalledTimes(2);

    expect(tx.product.updateMany).toHaveBeenNthCalledWith(1, {
      where: {
        id: 'product-a',
        stock: { gte: 2 },
      },
      data: {
        stock: { decrement: 2 },
      },
    });

    expect(tx.product.updateMany).toHaveBeenNthCalledWith(2, {
      where: {
        id: 'product-b',
        stock: { gte: 1 },
      },
      data: {
        stock: { decrement: 1 },
      },
    });

    expect(inventory.reserveForOrder).not.toHaveBeenCalled();
  });

  it('rejects the order when a conditional stock decrement fails', async () => {
    const { service, tx } = dependencies;

    tx.product.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.create(createOrderDto([{ productId: 'product-a', quantity: 6 }])),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'product-a',
        stock: { gte: 6 },
      },
      data: {
        stock: { decrement: 6 },
      },
    });
  });

  it('rejects an unknown product before creating an order', async () => {
    const { service, tx } = dependencies;

    await expect(
      service.create(
        createOrderDto([{ productId: 'missing-product', quantity: 1 }]),
      ),
    ).rejects.toMatchObject({
      status: 404,
    });

    expect(tx.order.create).not.toHaveBeenCalled();
    expect(tx.product.updateMany).not.toHaveBeenCalled();
  });
});
