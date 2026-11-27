import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  DeliveryFeeStatus,
  DeliveryMethod,
  OrderStatus,
  Prisma,
} from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrdersService } from './orders.service.js';

describe('OrdersService.updateDeliveryFee', () => {
  let service: OrdersService;
  let tx: any;
  let order: any;

  beforeEach(() => {
    const now = new Date('2026-11-26T00:00:00.000Z');

    order = {
      id: 'order-1',
      status: OrderStatus.PROCESSING,
      paymentMethod: 'CASH_ON_DELIVERY',
      deliveryMethod: DeliveryMethod.COURIER,
      deliveryFeeStatus: DeliveryFeeStatus.PENDING,
      userId: null,
      customerName: 'Test customer',
      customerPhone: '+996700123456',
      customerEmail: null,
      userType: 'INDIVIDUAL',
      companyName: null,
      inn: null,
      okpo: null,
      deliveryAddress: 'Bishkek, 10 Kievskaya',
      comment: null,
      totalAmount: new Prisma.Decimal('20.50'),
      deliveryFee: new Prisma.Decimal('0.00'),
      currency: 'KGS',
      createdAt: now,
      updatedAt: now,
      items: [
        {
          id: 'item-1',
          orderId: 'order-1',
          productId: 'product-1',
          productName: 'Chair',
          productSlug: 'chair',
          unitPrice: new Prisma.Decimal('10.25'),
          quantity: 2,
          createdAt: now,
        },
      ],
    };

    tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      order: {
        findUnique: vi.fn().mockImplementation(async () => order),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          ...order,
          ...data,
          items: order.items,
          user: null,
        })),
      },
    };

    const prisma = {
      $transaction: vi.fn(
        async (callback: (client: typeof tx) => Promise<unknown>) =>
          callback(tx),
      ),
    };

    service = new OrdersService(
      prisma as unknown as PrismaService,
      {} as InventoryService,
    );
  });

  it('saves the agreed delivery fee and recalculates the total from order item snapshots', async () => {
    const result = await service.updateDeliveryFee('order-1', {
      deliveryFee: '5.00',
    });

    expect(result.deliveryFeeStatus).toBe(DeliveryFeeStatus.CONFIRMED);
    expect(result.deliveryFee).toBe('5');
    expect(result.totalAmount).toBe('25.5');
  });

  it('confirms a zero delivery fee', async () => {
    const result = await service.updateDeliveryFee('order-1', {
      deliveryFee: '0',
    });

    expect(result.deliveryFeeStatus).toBe(DeliveryFeeStatus.CONFIRMED);
    expect(result.deliveryFee).toBe('0');
    expect(result.totalAmount).toBe('20.5');
  });

  it('rejects a delivery fee for pickup orders', async () => {
    order.deliveryMethod = DeliveryMethod.PICKUP;

    await expect(
      service.updateDeliveryFee('order-1', { deliveryFee: '5.00' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.order.update).not.toHaveBeenCalled();
  });

  it('rejects changing the delivery fee for a delivered order', async () => {
    order.status = OrderStatus.DELIVERED;

    await expect(
      service.updateDeliveryFee('order-1', { deliveryFee: '5.00' }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(tx.order.update).not.toHaveBeenCalled();
  });
});
