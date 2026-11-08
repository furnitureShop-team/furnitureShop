import { Test } from '@nestjs/testing';
import { OrderStatus, Role } from '@prisma/client';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { OrdersService } from './orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

const mockInventoryService = {
  reserveForOrder: vi.fn().mockResolvedValue(undefined),
  restoreCanceledOrder: vi.fn().mockResolvedValue(undefined),
  sellReservedOrderUnits: vi.fn().mockResolvedValue(undefined),
};

describe('OrdersService', () => {
  let service: OrdersService;
  let prisma: any;

  const mockOrder = {
    id: 'order-1',
    userId: 'customer-1',
    customerName: 'Иванов Иван',
    customerPhone: '+996700123456',
    customerEmail: 'ivan@mail.ru',
    deliveryAddress: 'ул. Ленина, 10, кв. 5',
    companyName: null,
    inn: null,
    okpo: null,
    comment: 'позвонить',
    status: OrderStatus.NEW,
    paymentMethod: 'CASH_ON_DELIVERY',
    deliveryMethod: 'COURIER',
    userType: 'INDIVIDUAL',
    totalAmount: '125.00',
    deliveryFee: '0.00',
    currency: 'KGS',
    createdAt: new Date('2026-10-18T00:00:00.000Z'),
    updatedAt: new Date('2026-10-18T00:00:00.000Z'),
    items: [
      {
        id: 'item-1',
        productName: 'Стул',
        productSlug: 'stul',
        unitPrice: '125.00',
        quantity: 1,
        productId: 'prod-1',
      },
    ],
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    prisma = {
      $transaction: vi.fn(),
      order: {
        findUnique: vi.fn(),
        updateMany: vi.fn(),
      },
    };

    prisma.$transaction.mockImplementation(async (cb: any) => {
      if (typeof cb === 'function') return cb(prisma);
      return Promise.all(cb);
    });

    const moduleRef = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: prisma },
        { provide: InventoryService, useValue: mockInventoryService },
      ],
    }).compile();

    service = moduleRef.get<OrdersService>(OrdersService);
  });

  describe('getPublicConfirmation', () => {
    it('returns confirmation details without customer personal data', async () => {
      const confirmation = {
        id: 'order-id',
        status: 'NEW',
        createdAt: new Date('2026-10-18T00:00:00.000Z'),
        totalAmount: '125.00',
        items: [
          {
            productName: 'Chair',
            productSlug: 'chair',
            unitPrice: '125.00',
            quantity: 1,
          },
        ],
      };
      prisma.order.findUnique.mockResolvedValue(confirmation);

      const result = await service.getPublicConfirmation('order-id');

      expect(prisma.order.findUnique).toHaveBeenCalledWith({
        where: { id: 'order-id' },
        select: {
          id: true,
          status: true,
          createdAt: true,
          totalAmount: true,
          items: {
            select: {
              productName: true,
              productSlug: true,
              unitPrice: true,
              quantity: true,
            },
          },
        },
      });
      expect(result).toEqual(confirmation);
      expect(result).not.toHaveProperty('customerName');
    });

    it('returns 404 for an unknown order', async () => {
      prisma.order.findUnique.mockResolvedValue(null);

      await expect(
        service.getPublicConfirmation('missing-id'),
      ).rejects.toBeInstanceOf(ResourceNotFoundException);
    });
  });

  describe('findOne & PII masking', () => {
    it('guest receives masked data', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      const res: any = await service.findOne('order-1');
      expect(res.customer.phone).toBe('+996 *** ** 56');
      expect(res.customer.deliveryAddress).toBe('ул. ***');
      expect(res.customer.email).toBe('i***@mail.ru');
      expect(res.userId).toBeNull();
    });

    it('MANAGER receives full data and availableTransitions', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      const res: any = await service.findOne('order-1', {
        id: 'm-1',
        role: Role.MANAGER,
      });
      expect(res.customerPhone).toBe('+996700123456');
      expect(res.deliveryAddress).toBe('ул. Ленина, 10, кв. 5');

      expect(res.availableTransitions).toEqual([
        OrderStatus.PROCESSING,
        OrderStatus.CANCELED,
      ]);
    });

    it('ADMIN receives full data', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      const res: any = await service.findOne('order-1', {
        id: 'a-1',
        role: Role.ADMIN,
      });
      expect(res.customerPhone).toBe('+996700123456');
    });

    it('owner (USER) receives full data', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      const res: any = await service.findOne('order-1', {
        id: 'customer-1',
        role: Role.USER,
      });
      expect(res.customer.phone).toBe('+996700123456');
    });

    it('other user receives masked data', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      const res: any = await service.findOne('order-1', {
        id: 'customer-2',
        role: Role.USER,
      });
      expect(res.customer.phone).toBe('+996 *** ** 56');
      expect(res.customer.deliveryAddress).toBe('ул. ***');
    });

    it('staff: include loads product and user (internal response intact)', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      await service.findOne('order-1', { id: 'm-1', role: Role.MANAGER });

      expect(prisma.order.findUnique).toHaveBeenCalledWith({
        where: { id: 'order-1' },
        include: {
          items: { include: { product: true } },
          user: { select: { email: true, username: true } },
        },
      });
    });
  });

  describe('safe public order response', () => {
    const forbiddenProductFields = [
      'wholesalePrice',
      'stock',
      'isActive',
      'product',
    ];

    it('guest: response has no internal product fields', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      const res: any = await service.findOne('order-1');

      for (const field of forbiddenProductFields) {
        expect(res).not.toHaveProperty(field);
        expect(res.items[0]).not.toHaveProperty(field);
      }
    });

    it('owner (USER): no internal fields, own PII unmasked', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      const res: any = await service.findOne('order-1', {
        id: 'customer-1',
        role: Role.USER,
      });

      for (const field of forbiddenProductFields) {
        expect(res).not.toHaveProperty(field);
        expect(res.items[0]).not.toHaveProperty(field);
      }
      expect(res.customer.phone).toBe('+996700123456');
    });

    it('other user: no internal fields, PII masked', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);
      const res: any = await service.findOne('order-1', {
        id: 'customer-2',
        role: Role.USER,
      });

      for (const field of forbiddenProductFields) {
        expect(res).not.toHaveProperty(field);
        expect(res.items[0]).not.toHaveProperty(field);
      }
      expect(res.customer.phone).toBe('+996 *** ** 56');
    });
  });

  describe('updateStatus', () => {
    it('allows NEW -> PROCESSING', async () => {
      prisma.order.findUnique
        .mockResolvedValueOnce({ ...mockOrder, status: OrderStatus.NEW })
        .mockResolvedValueOnce({
          ...mockOrder,
          status: OrderStatus.PROCESSING,
        });

      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.updateStatus(
        'order-1',
        { status: OrderStatus.PROCESSING },
        'actor-1',
      );

      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'order-1', status: OrderStatus.NEW },
        data: { status: OrderStatus.PROCESSING },
      });
      expect(result?.status).toBe(OrderStatus.PROCESSING);
      expect(result?.availableTransitions).toEqual([
        OrderStatus.DELIVERED,
        OrderStatus.CANCELED,
      ]);
    });

    it('allows NEW -> CANCELED and restores inventory', async () => {
      prisma.order.findUnique
        .mockResolvedValueOnce({ ...mockOrder, status: OrderStatus.NEW })
        .mockResolvedValueOnce({ ...mockOrder, status: OrderStatus.CANCELED });

      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      await service.updateStatus(
        'order-1',
        { status: OrderStatus.CANCELED },
        'actor-1',
      );

      expect(mockInventoryService.restoreCanceledOrder).toHaveBeenCalledWith(
        prisma,
        'order-1',
        mockOrder.items,
        'actor-1',
      );
    });

    it('allows PROCESSING -> DELIVERED and sells reserved units', async () => {
      prisma.order.findUnique
        .mockResolvedValueOnce({ ...mockOrder, status: OrderStatus.PROCESSING })
        .mockResolvedValueOnce({ ...mockOrder, status: OrderStatus.DELIVERED });

      prisma.order.updateMany.mockResolvedValue({ count: 1 });

      await service.updateStatus(
        'order-1',
        { status: OrderStatus.DELIVERED },
        'actor-1',
      );

      expect(mockInventoryService.sellReservedOrderUnits).toHaveBeenCalledWith(
        prisma,
        'order-1',
        mockOrder.items,
        'actor-1',
      );
    });

    it('rejects DELIVERED -> NEW', async () => {
      prisma.order.findUnique.mockResolvedValueOnce({
        ...mockOrder,
        status: OrderStatus.DELIVERED,
      });

      await expect(
        service.updateStatus('order-1', { status: OrderStatus.NEW }, 'actor-1'),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.order.updateMany).not.toHaveBeenCalled();
    });

    it('rejects CANCELED -> PROCESSING', async () => {
      prisma.order.findUnique.mockResolvedValueOnce({
        ...mockOrder,
        status: OrderStatus.CANCELED,
      });

      await expect(
        service.updateStatus(
          'order-1',
          { status: OrderStatus.PROCESSING },
          'actor-1',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects same status transition (NEW -> NEW)', async () => {
      prisma.order.findUnique.mockResolvedValueOnce({
        ...mockOrder,
        status: OrderStatus.NEW,
      });

      await expect(
        service.updateStatus('order-1', { status: OrderStatus.NEW }, 'actor-1'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects when order not found', async () => {
      prisma.order.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.updateStatus(
          'missing',
          { status: OrderStatus.PROCESSING },
          'actor-1',
        ),
      ).rejects.toBeInstanceOf(ResourceNotFoundException);
    });

    it('rejects when race condition occurs (updateMany count = 0)', async () => {
      prisma.order.findUnique.mockResolvedValueOnce({
        ...mockOrder,
        status: OrderStatus.NEW,
      });

      prisma.order.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.updateStatus(
          'order-1',
          { status: OrderStatus.PROCESSING },
          'actor-1',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
