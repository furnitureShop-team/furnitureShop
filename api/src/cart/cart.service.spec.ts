import { BadRequestException, NotFoundException } from '@nestjs/common';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { CartService } from './cart.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('CartService', () => {
  const prisma = {
    product: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    cartItem: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  };
  let service: CartService;

  const userId = 'user-123';
  const productId = '123e4567-e89b-12d3-a456-426614174000';

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CartService(prisma as unknown as PrismaService);
  });

  describe('addItem', () => {
    it('throws 404 if product is inactive or missing', async () => {
      prisma.product.findUnique.mockResolvedValue({
        id: productId,
        isActive: false,
        stock: 10,
      });

      await expect(
        service.addItem(userId, productId, 1),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws 400 if product is out of stock', async () => {
      prisma.product.findUnique.mockResolvedValue({
        id: productId,
        isActive: true,
        stock: 0,
      });

      await expect(
        service.addItem(userId, productId, 1),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('caps quantity to stock limit and uses upsert', async () => {
      prisma.product.findUnique.mockResolvedValue({
        id: productId,
        isActive: true,
        stock: 5,
      });

      prisma.cartItem.upsert.mockResolvedValue({
        id: 'cart-1',
        quantity: 12,
        product: {},
      });
      prisma.cartItem.update.mockResolvedValue({
        id: 'cart-1',
        quantity: 5,
        product: {},
      });

      await service.addItem(userId, productId, 10);

      expect(prisma.cartItem.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: { quantity: { increment: 5 } },
        }),
      );

      expect(prisma.cartItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { quantity: 5 },
        }),
      );
    });
  });

  describe('removeItem', () => {
    it('uses deleteMany for idempotency', async () => {
      prisma.cartItem.deleteMany.mockResolvedValue({ count: 1 });
      await service.removeItem(userId, productId);

      expect(prisma.cartItem.deleteMany).toHaveBeenCalledWith({
        where: { userId, productId },
      });
    });
  });

  describe('mergeGuestCart', () => {
    it('filters inactive products, caps to stock, and uses transaction', async () => {
      const dto = {
        items: [
          { productId: 'prod-active', quantity: 5 },
          { productId: 'prod-inactive', quantity: 2 },
        ],
      };

      prisma.product.findMany.mockResolvedValue([
        { id: 'prod-active', stock: 3 },
      ]);

      prisma.cartItem.findMany.mockResolvedValue([]);

      prisma.$transaction.mockImplementation((promises: Promise<unknown>[]) =>
        Promise.all(promises),
      );

      prisma.cartItem.upsert.mockResolvedValue({});

      await service.mergeGuestCart(userId, dto);

      expect(prisma.cartItem.upsert).toHaveBeenCalledTimes(1);

      expect(prisma.cartItem.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: { userId, productId: 'prod-active', quantity: 3 },
          update: { quantity: 3 },
        }),
      );
    });

    it('repeated merge does not increase quantities (idempotency)', async () => {
      const dto = { items: [{ productId: 'prod-1', quantity: 2 }] };

      prisma.product.findMany.mockResolvedValue([{ id: 'prod-1', stock: 10 }]);

      prisma.cartItem.findMany.mockResolvedValueOnce([
        { productId: 'prod-1', quantity: 1 },
      ]);
      prisma.cartItem.findMany.mockResolvedValue([
        {
          productId: 'prod-1',
          quantity: 2,
          product: { id: 'prod-1', isActive: true, stock: 10 },
        },
      ]);

      prisma.$transaction.mockImplementation((promises: Promise<unknown>[]) =>
        Promise.all(promises),
      );
      prisma.cartItem.upsert.mockResolvedValue({});

      await service.mergeGuestCart(userId, dto);

      expect(prisma.cartItem.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({
          update: { quantity: 2 },
        }),
      );

      prisma.cartItem.findMany.mockResolvedValueOnce([
        { productId: 'prod-1', quantity: 2 },
      ]);

      await service.mergeGuestCart(userId, dto);

      expect(prisma.cartItem.upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({
          update: { quantity: 2 },
        }),
      );
    });
  });
});
