import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { OrdersService } from './orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

const mockInventoryService = {
  reserveForOrder: vi.fn().mockResolvedValue(undefined),
  restoreCanceledOrder: vi.fn().mockResolvedValue(undefined),
  sellReservedOrderUnits: vi.fn().mockResolvedValue(undefined),
};

describe('OrdersService public confirmation', () => {
  const prisma = {
    order: {
      findUnique: vi.fn(),
    },
  };
  let service: OrdersService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new OrdersService(
      prisma as unknown as PrismaService,
      mockInventoryService as unknown as InventoryService,
    );
  });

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

describe('PII masking', () => {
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
    status: 'NEW',
    paymentMethod: 'CASH_ON_DELIVERY',
    deliveryMethod: 'COURIER',
    totalAmount: '125.00',
    deliveryFee: '0.00',
    currency: 'KGS',
    createdAt: new Date(),
    updatedAt: new Date(),
    items: [
      {
        productName: 'Стул',
        productSlug: 'stul',
        unitPrice: '125.00',
        quantity: 1,
        productId: 'prod-1',
      },
    ],
  };

  beforeEach(async () => {
    prisma = {
      order: {
        findUnique: vi.fn().mockResolvedValue(mockOrder),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: prisma },
        { provide: InventoryService, useValue: mockInventoryService },
      ],
    }).compile();

    service = moduleRef.get<OrdersService>(OrdersService);
  });

  it('guest receives masked data', async () => {
    const res: any = await service.findOne('order-1');
    expect(res.customer.phone).toBe('+996 *** ** 56');
    expect(res.customer.deliveryAddress).toBe('ул. ***');
    expect(res.customer.email).toBe('i***@mail.ru');
    expect(res.userId).toBeNull();
  });

  it('MANAGER receives full data', async () => {
    const res: any = await service.findOne('order-1', {
      id: 'm-1',
      role: Role.MANAGER,
    });
    expect(res.customerPhone).toBe('+996700123456');
    expect(res.deliveryAddress).toBe('ул. Ленина, 10, кв. 5');
  });

  it('ADMIN receives full data', async () => {
    const res: any = await service.findOne('order-1', {
      id: 'a-1',
      role: Role.ADMIN,
    });
    expect(res.customerPhone).toBe('+996700123456');
  });

  it('owner (USER) receives full data', async () => {
    const res: any = await service.findOne('order-1', {
      id: 'customer-1',
      role: Role.USER,
    });
    expect(res.customer.phone).toBe('+996700123456');
  });

  it('other user receives masked data', async () => {
    const res: any = await service.findOne('order-1', {
      id: 'customer-2',
      role: Role.USER,
    });
    expect(res.customer.phone).toBe('+996 *** ** 56');
    expect(res.customer.deliveryAddress).toBe('ул. ***');
  });
});

describe('safe public order response', () => {
  let service: OrdersService;
  let prisma: any;

  const forbiddenProductFields = [
    'wholesalePrice',
    'stock',
    'isActive',
    'product',
  ];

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
    status: 'NEW',
    paymentMethod: 'CASH_ON_DELIVERY',
    deliveryMethod: 'COURIER',
    totalAmount: '125.00',
    deliveryFee: '0.00',
    currency: 'KGS',
    createdAt: new Date('2026-10-18T00:00:00.000Z'),
    updatedAt: new Date('2026-10-18T00:00:00.000Z'),
    items: [
      {
        productName: 'Стул',
        productSlug: 'stul',
        unitPrice: '125.00',
        quantity: 1,
        productId: 'prod-1',
      },
    ],
  };

  beforeEach(async () => {
    prisma = {
      order: {
        findUnique: vi.fn().mockResolvedValue(mockOrder),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: prisma },
        { provide: InventoryService, useValue: mockInventoryService },
      ],
    }).compile();

    service = moduleRef.get<OrdersService>(OrdersService);
  });

  it('guest: response has no internal product fields', async () => {
    const res: any = await service.findOne('order-1');

    for (const field of forbiddenProductFields) {
      expect(res).not.toHaveProperty(field);
      expect(res.items[0]).not.toHaveProperty(field);
    }
  });

  it('guest: include does not load product', async () => {
    await service.findOne('order-1');

    expect(prisma.order.findUnique).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      include: { items: true },
    });
  });

  it('owner (USER): no internal fields, own PII unmasked', async () => {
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

  it('staff: include loads product (internal response intact)', async () => {
    await service.findOne('order-1', { id: 'm-1', role: Role.MANAGER });

    expect(prisma.order.findUnique).toHaveBeenCalledWith({
      where: { id: 'order-1' },
      include: { items: { include: { product: true } } },
    });
  });

  it('staff: product with wholesalePrice is preserved', async () => {
    const staffOrder = {
      ...mockOrder,
      items: [
        {
          ...mockOrder.items[0],
          product: {
            id: 'prod-1',
            name: 'Стул',
            slug: 'stul',
            price: '125.00',
            wholesalePrice: '80.00',
            stock: 10,
            isActive: true,
          },
        },
      ],
    };
    prisma.order.findUnique.mockResolvedValue(staffOrder);

    const res: any = await service.findOne('order-1', {
      id: 'm-1',
      role: Role.MANAGER,
    });

    expect(res.items[0].product).toBeDefined();
    expect(res.items[0].product.wholesalePrice).toBe('80.00');
  });
});
