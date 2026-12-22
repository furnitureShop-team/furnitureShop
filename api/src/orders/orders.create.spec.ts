import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateOrderDto } from './dto/create-order.dto.js';
import { OrdersService } from './orders.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';

function createDependencies() {
  const products = [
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
  ];
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    product: {
      findMany: vi.fn().mockResolvedValue(products),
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

  return { tx, prisma, inventory, service, products };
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
        isActive: true,
      },
      data: {
        stock: { decrement: 2 },
      },
    });

    expect(tx.product.updateMany).toHaveBeenNthCalledWith(2, {
      where: {
        id: 'product-b',
        stock: { gte: 1 },
        isActive: true,
      },
      data: {
        stock: { decrement: 1 },
      },
    });

    expect(inventory.reserveForOrder).not.toHaveBeenCalled();
  });

  it('rejects insufficient stock before writing or reserving any item', async () => {
    const { service, tx, inventory, products } = dependencies;
    products[0].inventoryManaged = true;

    await expect(
      service.create(
        createOrderDto([
          { productId: 'product-a', quantity: 1 },
          { productId: 'product-b', quantity: 6 },
        ]),
      ),
    ).rejects.toMatchObject({
      status: 400,
      message: 'Not enough stock for product "Table"',
    });

    expect(tx.order.create).not.toHaveBeenCalled();
    expect(tx.product.updateMany).not.toHaveBeenCalled();
    expect(inventory.reserveForOrder).not.toHaveBeenCalled();
  });

  it('accepts the exact Decimal(12,2) maximum for an order', async () => {
    const { service, tx, products } = dependencies;
    products[0].price = new Prisma.Decimal('99999999.99');
    products[0].stock = 100;
    products[1].price = new Prisma.Decimal('0.99');

    await expect(
      service.create(
        createOrderDto([
          { productId: 'product-a', quantity: 100 },
          { productId: 'product-b', quantity: 1 },
        ]),
      ),
    ).resolves.toEqual({ id: 'order-1' });

    const [query] = tx.order.create.mock.calls[0]!;
    expect(query.data.totalAmount).toBeInstanceOf(Prisma.Decimal);
    expect(query.data.totalAmount.toString()).toBe('9999999999.99');
  });

  it.each([100, 1000])(
    'rejects a total outside Decimal(12,2) with a valid quantity of %d',
    async (quantity) => {
      const { service, tx, inventory, products } = dependencies;
      products[0].price = new Prisma.Decimal('99999999.99');
      products[0].stock = quantity;
      products[1].price = new Prisma.Decimal('1.00');

      await expect(
        service.create(
          createOrderDto([
            { productId: 'product-a', quantity },
            { productId: 'product-b', quantity: 1 },
          ]),
        ),
      ).rejects.toMatchObject({
        status: 400,
        message: 'Order total must not exceed 9999999999.99',
      });

      expect(tx.order.create).not.toHaveBeenCalled();
      expect(tx.product.updateMany).not.toHaveBeenCalled();
      expect(inventory.reserveForOrder).not.toHaveBeenCalled();
    },
  );

  it('rejects the order when a conditional stock decrement fails after creation', async () => {
    const { service, tx, inventory } = dependencies;

    tx.product.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.create(createOrderDto([{ productId: 'product-a', quantity: 5 }])),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.order.create).toHaveBeenCalledOnce();

    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'product-a',
        stock: { gte: 5 },
        isActive: true,
      },
      data: {
        stock: { decrement: 5 },
      },
    });
    expect(inventory.reserveForOrder).not.toHaveBeenCalled();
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

  it('notifies staff about the order after it is committed', async () => {
    const { prisma, inventory, tx } = dependencies;
    tx.order.create.mockResolvedValue({
      id: 'order-1',
      customerName: 'Test customer',
      totalAmount: new Prisma.Decimal('0.30'),
      currency: 'KGS',
    } as never);
    const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
    const service = new OrdersService(
      prisma as unknown as PrismaService,
      inventory as unknown as InventoryService,
      notifications as unknown as NotificationsService,
    );

    await service.create(createOrderDto());

    expect(notifications.notify).toHaveBeenCalledWith(
      'ORDER_CREATED',
      'order-1',
      {
        customerName: 'Test customer',
        totalAmount: '0.3',
        currency: 'KGS',
        itemsCount: 2,
      },
    );
  });

  it('does not notify when the order transaction fails', async () => {
    const { prisma, inventory, tx } = dependencies;
    tx.order.create.mockRejectedValue(new Error('db'));
    const notifications = { notify: vi.fn() };
    const service = new OrdersService(
      prisma as unknown as PrismaService,
      inventory as unknown as InventoryService,
      notifications as unknown as NotificationsService,
    );

    await expect(service.create(createOrderDto())).rejects.toThrow('db');
    expect(notifications.notify).not.toHaveBeenCalled();
  });
});
