import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { OrdersService } from './orders.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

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