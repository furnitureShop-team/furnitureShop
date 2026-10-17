import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrdersService } from './orders.service.js';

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
    expect(result).not.toHaveProperty('customerPhone');
    expect(result).not.toHaveProperty('customerEmail');
    expect(result).not.toHaveProperty('deliveryAddress');
  });

  it('returns 404 for an unknown order', async () => {
    prisma.order.findUnique.mockResolvedValue(null);

    expect(service.getPublicConfirmation('missing-id')).rejects.toBeInstanceOf(
      ResourceNotFoundException,
    );
  });
});
