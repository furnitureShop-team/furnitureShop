import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ProductsService } from './products.service.js';
import { FindProductsDto } from './dto/find-products.dto.js';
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

describe('ProductsService wholesale price updates', () => {
  const existingProduct = {
    id: 'product-1',
    name: 'Original chair',
    slug: 'original-chair',
    stock: 4,
    inventoryManaged: false,
    wholesalePrice: '25.00',
  };

  const findUnique = vi.fn();
  const update = vi.fn();
  const service = new ProductsService({
    product: { findUnique, update },
  } as unknown as PrismaService);

  beforeEach(() => {
    vi.clearAllMocks();
    findUnique.mockResolvedValue(existingProduct);
    update.mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({
        ...existingProduct,
        ...data,
      }),
    );
  });

  it('preserves the stored wholesale price when an unrelated field changes', async () => {
    const result = await service.update('product-1', {
      name: 'Updated chair',
    } as any);

    expect(result.wholesalePrice).toBe('25.00');
    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0][0].data).not.toHaveProperty('wholesalePrice');
  });
});

describe('ProductsService public boolean filters', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const parseQuery = (
    query: Record<string, unknown>,
  ): Promise<FindProductsDto> =>
    pipe.transform(query, { type: 'query', metatype: FindProductsDto });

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

  it.each([
    ['new', '1', { isNew: true }],
    ['new', 'true', { isNew: true }],
    ['new', '0', { isNew: false }],
    ['new', 'false', { isNew: false }],
    ['hit', '1', { isHit: true }],
    ['hit', 'true', { isHit: true }],
    ['hit', '0', { isHit: false }],
    ['hit', 'false', { isHit: false }],
  ] as const)(
    'applies %s=%s to both Prisma queries',
    async (parameter, value, filter) => {
      const { service, findMany, count } = createService();
      const query = await parseQuery({ [parameter]: value });
      const where = { isActive: true, ...filter };

      await service.findAll(query);

      expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
      expect(count).toHaveBeenCalledWith({ where });
    },
  );

  it('uses only the active-product filter when flags are omitted', async () => {
    const { service, findMany, count } = createService();
    const where = { isActive: true };

    await service.findAll(await parseQuery({}));

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
    expect(count).toHaveBeenCalledWith({ where });
  });

  it.each(['new', 'hit'] as const)(
    'rejects an invalid %s filter',
    async (parameter) => {
      await expect(parseQuery({ [parameter]: 'yes' })).rejects.toMatchObject({
        status: 400,
      });
    },
  );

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
