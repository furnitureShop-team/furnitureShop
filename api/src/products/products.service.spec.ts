import { BadRequestException } from '@nestjs/common';
import { ProductsService } from './products.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

    expect(
      service.update('product-1', { stock: 5 } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });
});

describe('ProductsService sale filter', () => {
  const createService = () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = {
      product: {
        findMany,
      },
    };

    return {
      service: new ProductsService(prisma as unknown as PrismaService),
      findMany,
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
