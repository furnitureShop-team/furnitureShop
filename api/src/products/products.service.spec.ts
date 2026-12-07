import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ProductsService } from './products.service.js';
import { FindProductsDto } from './dto/find-products.dto.js';
import { adminProductSelect } from './admin-product.select.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { Prisma } from '@prisma/client';
import { publicProductSelect } from './public-product.select.js';

describe('ProductsService public detail lookup', () => {
  const findUnique = vi.fn();
  const service = new ProductsService({
    product: { findUnique },
  } as unknown as PrismaService);

  const activeProduct = {
    id: 'product-id',
    slug: 'oak-chair',
    isActive: true,
    category: {
      name: 'Chair category',
      nameKy: null,
      nameEn: null,
    },
  };

  beforeEach(() => {
    findUnique.mockReset();
  });

  it('finds a product by ID', async () => {
    findUnique.mockResolvedValueOnce(activeProduct);

    await expect(service.findOne('product-id')).resolves.toMatchObject({
      id: 'product-id',
      slug: 'oak-chair',
      category: { name: 'Chair category' },
    });

    expect(findUnique).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'product-id' },
      select: publicProductSelect,
    });
  });

  it('falls back to slug when no product has the requested ID', async () => {
    findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(activeProduct);

    await expect(service.findOne('oak-chair')).resolves.toMatchObject({
      id: 'product-id',
      slug: 'oak-chair',
      category: { name: 'Chair category' },
    });

    expect(findUnique).toHaveBeenNthCalledWith(1, {
      where: { id: 'oak-chair' },
      select: publicProductSelect,
    });
    expect(findUnique).toHaveBeenNthCalledWith(2, {
      where: { slug: 'oak-chair' },
      select: publicProductSelect,
    });
  });

  it('gives an ID match priority over a slug match', async () => {
    const productWithMatchingId = {
      ...activeProduct,
      id: 'shared-value',
      slug: 'id-match',
    };
    findUnique.mockResolvedValueOnce(productWithMatchingId);

    await expect(service.findOne('shared-value')).resolves.toMatchObject({
      id: 'shared-value',
      slug: 'id-match',
      category: { name: 'Chair category' },
    });

    expect(findUnique).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'shared-value' },
      select: publicProductSelect,
    });
  });

  it('does not return an inactive product found by ID', async () => {
    findUnique.mockResolvedValueOnce({
      ...activeProduct,
      isActive: false,
    });

    await expect(service.findOne('product-id')).rejects.toBeInstanceOf(
      ResourceNotFoundException,
    );

    expect(findUnique).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'product-id' },
      select: publicProductSelect,
    });
  });

  it('does not return an inactive product found by slug', async () => {
    findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ ...activeProduct, isActive: false });

    await expect(service.findOne('oak-chair')).rejects.toBeInstanceOf(
      ResourceNotFoundException,
    );
  });
});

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
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(0);

    const transaction = vi.fn(async (queries: Promise<unknown>[]) =>
      Promise.all(queries),
    );

    const prisma = {
      product: {
        findMany,
        count,
      },
      $transaction: transaction,
    };

    return {
      service: new ProductsService(prisma as unknown as PrismaService),
      findMany,
      count,
      transaction,
    };
  };

  it('uses one RepeatableRead batch for the page and count queries', async () => {
    const { service, findMany, count, transaction } = createService();

    await service.findAll();

    expect(transaction).toHaveBeenCalledOnce();
    expect(transaction).toHaveBeenCalledWith(expect.any(Array), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    expect(transaction.mock.calls[0][0]).toHaveLength(2);

    const where = { isActive: true };

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where,
        skip: 0,
        take: 25,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: publicProductSelect,
      }),
    );
    expect(count).toHaveBeenCalledWith({ where });
  });

  it('filters the category and its children by slug', async () => {
    const { service, findMany, count, transaction } = createService();

    await service.findAll({ categorySlug: 'sofas' });

    const where = {
      isActive: true,
      OR: [
        {
          category: {
            is: { slug: 'sofas' },
          },
        },
        {
          category: {
            is: {
              parent: {
                is: { slug: 'sofas' },
              },
            },
          },
        },
      ],
    };

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
    expect(count).toHaveBeenCalledWith({ where });
    expect(transaction).toHaveBeenCalledOnce();
  });

  it('returns an empty result when the category slug matches no products', async () => {
    const { service, findMany, count, transaction } = createService();

    await expect(
      service.findAll({ categorySlug: 'unknown', page: 2, limit: 10 }),
    ).resolves.toEqual({
      data: [],
      total: 0,
      page: 2,
      limit: 10,
      totalPages: 0,
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          OR: [
            {
              category: {
                is: { slug: 'unknown' },
              },
            },
            {
              category: {
                is: {
                  parent: {
                    is: { slug: 'unknown' },
                  },
                },
              },
            },
          ],
        },
      }),
    );
    expect(count).toHaveBeenCalledOnce();
    expect(transaction).toHaveBeenCalledOnce();
  });

  it('applies category ID and combined boolean filters to both queries', async () => {
    const { service, findMany, count } = createService();

    await service.findAll({
      categoryId: 'category-id',
      sale: true,
      new: false,
      hit: true,
    });

    const where = {
      isActive: true,
      isSale: true,
      isNew: false,
      isHit: true,
      OR: [
        { categoryId: 'category-id' },
        { category: { parentId: 'category-id' } },
      ],
    };

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
    expect(count).toHaveBeenCalledWith({ where });
  });

  it('returns pagination data when no products match', async () => {
    const { service } = createService();

    await expect(service.findAll()).resolves.toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });
  });

  it('returns an empty page when the requested page is out of range', async () => {
    const { service, findMany, count } = createService();
    count.mockResolvedValue(27);

    await expect(service.findAll({ page: 4, limit: 10 })).resolves.toEqual({
      data: [],
      total: 27,
      page: 4,
      limit: 10,
      totalPages: 3,
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 30,
        take: 10,
      }),
    );
  });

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
