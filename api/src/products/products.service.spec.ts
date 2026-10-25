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
