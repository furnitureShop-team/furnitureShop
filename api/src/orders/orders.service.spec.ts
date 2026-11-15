import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OrderStatus, Prisma, Role } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrdersService } from './orders.service.js';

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
      $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn(),
      order: {
        findUnique: vi.fn(),
        updateMany: vi.fn(),
        count: vi.fn(),
        findMany: vi.fn(),
      },
    };

    prisma.$transaction.mockImplementation(async (callback: any) => {
      if (typeof callback === 'function') {
        return callback(prisma);
      }

      return Promise.all(callback);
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

      const result: any = await service.findOne('order-1');

      expect(result.customer.phone).toBe('+996 *** ** 56');
      expect(result.customer.deliveryAddress).toBe('ул. ***');
      expect(result.customer.email).toBe('i***@mail.ru');
      expect(result.userId).toBeNull();
    });

    it('MANAGER receives full data and availableTransitions', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);

      const result: any = await service.findOne('order-1', {
        id: 'm-1',
        role: Role.MANAGER,
      });

      expect(result.customerPhone).toBe('+996700123456');
      expect(result.deliveryAddress).toBe('ул. Ленина, 10, кв. 5');
      expect(result.availableTransitions).toEqual([
        OrderStatus.PROCESSING,
        OrderStatus.CANCELED,
      ]);
    });

    it('ADMIN receives full data', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);

      const result: any = await service.findOne('order-1', {
        id: 'a-1',
        role: Role.ADMIN,
      });

      expect(result.customerPhone).toBe('+996700123456');
    });

    it('owner (USER) receives full data', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);

      const result: any = await service.findOne('order-1', {
        id: 'customer-1',
        role: Role.USER,
      });

      expect(result.customer.phone).toBe('+996700123456');
    });

    it('other user receives masked data', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);

      const result: any = await service.findOne('order-1', {
        id: 'customer-2',
        role: Role.USER,
      });

      expect(result.customer.phone).toBe('+996 *** ** 56');
      expect(result.customer.deliveryAddress).toBe('ул. ***');
    });

    it('staff query includes product and user data', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);

      await service.findOne('order-1', {
        id: 'm-1',
        role: Role.MANAGER,
      });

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

    it('guest response has no internal product fields', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);

      const result: any = await service.findOne('order-1');

      for (const field of forbiddenProductFields) {
        expect(result).not.toHaveProperty(field);
        expect(result.items[0]).not.toHaveProperty(field);
      }
    });

    it('owner response has no internal fields and keeps own PII unmasked', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);

      const result: any = await service.findOne('order-1', {
        id: 'customer-1',
        role: Role.USER,
      });

      for (const field of forbiddenProductFields) {
        expect(result).not.toHaveProperty(field);
        expect(result.items[0]).not.toHaveProperty(field);
      }

      expect(result.customer.phone).toBe('+996700123456');
    });

    it('other user response has no internal fields and masks PII', async () => {
      prisma.order.findUnique.mockResolvedValue(mockOrder);

      const result: any = await service.findOne('order-1', {
        id: 'customer-2',
        role: Role.USER,
      });

      for (const field of forbiddenProductFields) {
        expect(result).not.toHaveProperty(field);
        expect(result.items[0]).not.toHaveProperty(field);
      }

      expect(result.customer.phone).toBe('+996 *** ** 56');
    });
  });

  describe('findAll', () => {
    beforeEach(() => {
      prisma.order.count.mockResolvedValue(0);
      prisma.order.findMany.mockResolvedValue([]);
    });

    it('uses default pagination and returns the documented response shape', async () => {
      prisma.order.count.mockResolvedValue(26);
      prisma.order.findMany.mockResolvedValue([mockOrder]);

      const result = await service.findAll({} as any);

      expect(prisma.order.count).toHaveBeenCalledWith({ where: {} });
      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: 0,
          take: 25,
        }),
      );

      expect(result).toMatchObject({
        data: [{ id: 'order-1' }],
        total: 26,
        page: 1,
        limit: 25,
        totalPages: 2,
      });
    });

    it('applies search, status and date filters to both count and page queries', async () => {
      prisma.order.count.mockResolvedValue(14);
      prisma.order.findMany.mockResolvedValue([mockOrder]);

      const result = await service.findAll({
        search: '  Иван  ',
        status: OrderStatus.PROCESSING,
        startDate: '2026-11-05',
        endDate: '2026-11-08',
        page: 2,
        limit: 10,
      } as any);

      const expectedWhere = {
        status: OrderStatus.PROCESSING,
        createdAt: {
          gte: new Date('2026-11-04T18:00:00.000Z'),
          lt: new Date('2026-11-08T18:00:00.000Z'),
        },
        OR: [
          { customerName: { contains: 'Иван', mode: 'insensitive' } },
          { customerPhone: { contains: 'Иван', mode: 'insensitive' } },
          { id: { contains: 'Иван', mode: 'insensitive' } },
        ],
      };

      expect(prisma.order.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expectedWhere,
          skip: 10,
          take: 10,
        }),
      );

      expect(result).toMatchObject({
        total: 14,
        page: 2,
        limit: 10,
        totalPages: 2,
      });

      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      });
    });

    it('moves an out-of-range page to the last page with results', async () => {
      prisma.order.count.mockResolvedValue(21);
      prisma.order.findMany.mockResolvedValue([mockOrder]);

      const result = await service.findAll({
        page: 8,
        limit: 10,
      } as any);

      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 10,
        }),
      );

      expect(result).toMatchObject({
        data: [{ id: 'order-1' }],
        total: 21,
        page: 3,
        limit: 10,
        totalPages: 3,
      });
    });

    it('returns an empty result when no orders match the filters', async () => {
      prisma.order.count.mockResolvedValue(0);
      prisma.order.findMany.mockResolvedValue([]);

      const result = await service.findAll({
        status: OrderStatus.DELIVERED,
        page: 1,
        limit: 10,
      } as any);

      expect(result).toMatchObject({
        data: [],
        total: 0,
        page: 1,
        limit: 10,
        totalPages: 0,
      });
    });

    it('rejects a date range where the start is after the end', async () => {
      await expect(
        service.findAll({
          startDate: '2026-11-09',
          endDate: '2026-11-08',
        } as any),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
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
        .mockResolvedValueOnce({
          ...mockOrder,
          status: OrderStatus.CANCELED,
        });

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
        .mockResolvedValueOnce({
          ...mockOrder,
          status: OrderStatus.PROCESSING,
        })
        .mockResolvedValueOnce({
          ...mockOrder,
          status: OrderStatus.DELIVERED,
        });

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

    it('rejects DELIVERED -> CANCELED without calling inventory restoration', async () => {
      prisma.order.findUnique.mockResolvedValueOnce({
        ...mockOrder,
        status: OrderStatus.DELIVERED,
      });

      await expect(
        service.updateStatus(
          'order-1',
          { status: OrderStatus.CANCELED },
          'actor-1',
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.order.updateMany).not.toHaveBeenCalled();
      expect(mockInventoryService.restoreCanceledOrder).not.toHaveBeenCalled();
    });

    it('rejects CANCELED -> CANCELED without calling inventory restoration again', async () => {
      prisma.order.findUnique.mockResolvedValueOnce({
        ...mockOrder,
        status: OrderStatus.CANCELED,
      });

      await expect(
        service.updateStatus(
          'order-1',
          { status: OrderStatus.CANCELED },
          'actor-1',
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.order.updateMany).not.toHaveBeenCalled();
      expect(mockInventoryService.restoreCanceledOrder).not.toHaveBeenCalled();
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

    it('rejects when order is not found', async () => {
      prisma.order.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.updateStatus(
          'missing',
          { status: OrderStatus.PROCESSING },
          'actor-1',
        ),
      ).rejects.toBeInstanceOf(ResourceNotFoundException);
    });

    it('rejects when a race condition occurs (updateMany count = 0)', async () => {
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
