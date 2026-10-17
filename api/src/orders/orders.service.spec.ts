import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { OrdersService } from './orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

describe('OrdersService public confirmation', () => {
  const prisma = {
    order: {
      findUnique: vi.fn(),
    },
  };
  let service: OrdersService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new OrdersService(prisma as unknown as PrismaService);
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

    // Добавил await, чтобы исправить предупреждение Vitest
    await expect(service.getPublicConfirmation('missing-id')).rejects.toBeInstanceOf(
      ResourceNotFoundException,
    );
  });
});

describe('OrdersService — Маскирование PII (Task-044)', () => {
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
    items: [],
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
      ],
    }).compile();

    service = moduleRef.get<OrdersService>(OrdersService);
  });

  it('гость получает замаскированные данные', async () => {
    const res: any = await service.findOne('order-1');
    expect(res.customerPhone).toBe('+996 *** ** 56');
    expect(res.deliveryAddress).toBe('ул. ***');
    expect(res.customerEmail).toBe('i***@mail.ru');
    expect(res.userId).toBeNull();
  });

  it('MANAGER получает полные данные', async () => {
    const res: any = await service.findOne('order-1', { id: 'm-1', role: Role.MANAGER });
    expect(res.customerPhone).toBe('+996700123456');
    expect(res.deliveryAddress).toBe('ул. Ленина, 10, кв. 5');
  });

  it('ADMIN получает полные данные', async () => {
    const res: any = await service.findOne('order-1', { id: 'a-1', role: Role.ADMIN });
    expect(res.customerPhone).toBe('+996700123456');
  });

  it('CUSTOMER (владелец) получает полные данные', async () => {
    const res: any = await service.findOne('order-1', { id: 'customer-1', role: Role.USER });
    expect(res.customerPhone).toBe('+996700123456');
  });

  it('CUSTOMER (чужой) получает замаскированные данные', async () => {
    const res: any = await service.findOne('order-1', { id: 'customer-2', role: Role.USER });
    expect(res.customerPhone).toBe('+996 *** ** 56');
    expect(res.deliveryAddress).toBe('ул. ***');
  });
});