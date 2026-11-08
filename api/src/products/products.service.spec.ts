import { BadRequestException } from '@nestjs/common';
import { ProductsService } from './products.service.js';
import { adminProductSelect } from './admin-product.select.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

describe('ProductsService inventory managed stock', () => {
  let service: ProductsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      product: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
    };
    service = new ProductsService(prisma as PrismaService);
  });

  it('does not allow direct stock edits after warehouse tracking is enabled', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'product-1',
      stock: 4,
      inventoryManaged: true,
    });

    await expect(
      service.update('product-1', { stock: 5 } as any),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.product.update).not.toHaveBeenCalled();
  });
});

describe('ProductsService sale filter', () => {
  const createService = () => {
    const transactionClient = {
      category: {
        findUnique: vi.fn(),
      },
      product: {
        findMany: vi.fn().mockResolvedValue([]),
        count: vi.fn().mockResolvedValue(0),
      },
    };

    const prisma = {
      $transaction: vi.fn(
        async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
          callback(transactionClient),
      ),
    };

    return {
      service: new ProductsService(prisma as unknown as PrismaService),
      findMany: transactionClient.product.findMany,
      count: transactionClient.product.count,
      transaction: prisma.$transaction,
    };
  };

  it.each([true, false])(
    'passes sale=%s directly to the Prisma filter',
    async (sale) => {
      const { service, findMany } = createService();

      await service.findAll({ sale });

      expect(findMany).toHaveBeenCalledOnce();
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            isActive: true,
            isSale: sale,
          },
        }),
      );
    },
  );

  it('does not add a sale filter for an empty query', async () => {
    const { service, findMany } = createService();

    await service.findAll({});

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
        },
      }),
    );
  });

  it('does not add a sale filter when called without arguments', async () => {
    const { service, findMany } = createService();

    await service.findAll();

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
        },
      }),
    );
  });
});

describe('ProductsService restore', () => {
  let service: ProductsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      product: {
        findUnique: vi.fn(),
        update: vi.fn(),
      },
    };
    service = new ProductsService(prisma as PrismaService);
  });

  it('restores a soft-deleted product without changing its order history', async () => {
    const deletedProduct = {
      id: 'product-1',
      isActive: false,
      name: 'Chair',
      orderItems: [{ id: 'order-item-1', productName: 'Chair' }],
    };
    const restoredProduct = { ...deletedProduct, isActive: true };
    prisma.product.findUnique.mockResolvedValue(deletedProduct);
    prisma.product.update.mockResolvedValue(restoredProduct);

    const result = await service.restore('product-1');

    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: 'product-1' },
      data: { isActive: true },
      select: adminProductSelect,
    });
    expect(result).toEqual(restoredProduct);
  });

  it('is idempotent when the product is already active', async () => {
    const activeProduct = { id: 'product-1', isActive: true };
    prisma.product.findUnique.mockResolvedValue(activeProduct);

    await expect(service.restore('product-1')).resolves.toEqual(activeProduct);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('returns not found when the product does not exist', async () => {
    prisma.product.findUnique.mockResolvedValue(null);

    await expect(service.restore('missing-product')).rejects.toBeInstanceOf(
      ResourceNotFoundException,
    );
    expect(prisma.product.update).not.toHaveBeenCalled();
  });
});
