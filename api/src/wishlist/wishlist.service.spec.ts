import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { publicProductSelect } from '../products/public-product.select.js';
import { WishlistService } from './wishlist.service.js';
import { WishlistQueryDto } from './dto/wishlist-query.dto.js';

describe('WishlistService', () => {
  const userId = 'customer-a';
  const productId = '123e4567-e89b-42d3-a456-426614174000';
  const otherProductId = '123e4567-e89b-42d3-a456-426614174001';
  const prisma = {
    product: { findFirst: vi.fn(), findMany: vi.fn() },
    wishlist: {
      findMany: vi.fn(),
      count: vi.fn(),
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  };
  let service: WishlistService;

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation(async (input: unknown) => {
      if (typeof input === 'function') return input(prisma);
      return Promise.all(input as Promise<unknown>[]);
    });
    prisma.wishlist.findMany.mockResolvedValue([]);
    prisma.wishlist.count.mockResolvedValue(0);
    prisma.wishlist.createMany.mockResolvedValue({ count: 1 });
    prisma.wishlist.deleteMany.mockResolvedValue({ count: 0 });
    service = new WishlistService(prisma as unknown as PrismaService);
  });

  it('paginates active products for the current user with a consistent count', async () => {
    const query = Object.assign(new WishlistQueryDto(), { page: 2, limit: 10 });
    prisma.wishlist.count.mockResolvedValue(15);

    const result = await service.findAll(userId, query);
    const args = prisma.wishlist.findMany.mock.calls[0][0];

    expect(args).toEqual({
      where: { userId, product: { is: { isActive: true } } },
      skip: 10,
      take: 10,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: { product: { select: publicProductSelect } },
    });
    expect(prisma.wishlist.count).toHaveBeenCalledWith({ where: args.where });
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Array), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    expect(result).toEqual({
      data: [],
      total: 15,
      page: 2,
      limit: 10,
      totalPages: 2,
    });
    expect(publicProductSelect).not.toHaveProperty('wholesalePrice');
  });

  it('returns the default empty page', async () => {
    await expect(
      service.findAll(userId, new WishlistQueryDto()),
    ).resolves.toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });
  });

  it.each([
    ['ru', 'Диван', 'Описание', 'Мебель'],
    ['ky', 'Диван KY', 'Описание', 'Мебель'],
    ['en', 'Sofa', 'Description', 'Furniture'],
  ] as const)(
    'localizes product and category text to %s with fallback',
    async (locale, name, description, categoryName) => {
      prisma.wishlist.findMany.mockResolvedValue([
        {
          product: {
            id: productId,
            name: 'Диван',
            nameKy: 'Диван KY',
            nameEn: 'Sofa',
            description: 'Описание',
            descriptionKy: null,
            descriptionEn: 'Description',
            price: '100',
            stock: 0,
            images: [{ url: '/static/demo/test.webp' }],
            category: {
              id: 'category-a',
              name: 'Мебель',
              nameKy: null,
              nameEn: 'Furniture',
            },
          },
        },
      ]);
      prisma.wishlist.count.mockResolvedValue(1);

      const result = await service.findAll(
        userId,
        Object.assign(new WishlistQueryDto(), { locale }),
      );

      expect(result.data[0]).toMatchObject({
        name,
        description,
        category: { name: categoryName },
        price: '100',
        stock: 0,
        images: [{ url: '/static/demo/test.webp' }],
      });
      for (const key of [
        'nameKy',
        'nameEn',
        'descriptionKy',
        'descriptionEn',
      ]) {
        expect(result.data[0]).not.toHaveProperty(key);
      }
      expect(result.data[0].category).not.toHaveProperty('nameKy');
      expect(result.data[0].category).not.toHaveProperty('nameEn');
    },
  );

  it.each([2_147_483_647, Number.MAX_SAFE_INTEGER])(
    'rejects an unrepresentable offset for page %s before querying',
    async (page) => {
      const query = Object.assign(new WishlistQueryDto(), { page, limit: 100 });
      await expect(service.findAll(userId, query)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.wishlist.findMany).not.toHaveBeenCalled();
    },
  );

  it('adds an active product without requiring stock and prevents duplicates', async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: productId }]);
    prisma.wishlist.createMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    await expect(service.add(userId, productId.toUpperCase())).resolves.toEqual(
      { productId },
    );
    await expect(service.add(userId, productId)).resolves.toEqual({
      productId,
    });
    const sql = prisma.$queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(sql.text).toContain('FOR SHARE');
    expect(sql.text).toContain('ORDER BY "id" ASC');
    expect(sql.text).toContain('"isActive" = true');
    expect(sql.values).toEqual([productId]);
    expect(prisma.wishlist.createMany).toHaveBeenCalledTimes(2);
    expect(prisma.wishlist.createMany).toHaveBeenCalledWith({
      data: [{ userId, productId }],
      skipDuplicates: true,
    });
  });

  it('rejects a missing or inactive product before writing', async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(service.add(userId, productId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.wishlist.createMany).not.toHaveBeenCalled();
  });

  it('propagates database failures instead of reporting a successful addition', async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: productId }]);
    const error = new Error('database unavailable');
    prisma.wishlist.createMany.mockRejectedValue(error);
    await expect(service.add(userId, productId)).rejects.toBe(error);
  });

  it('removes only the current user item and tolerates repeated removal', async () => {
    prisma.wishlist.deleteMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValue({ count: 0 });
    await expect(
      service.remove(userId, productId.toUpperCase()),
    ).resolves.toEqual({ success: true });
    await expect(service.remove(userId, productId)).resolves.toEqual({
      success: true,
    });
    expect(prisma.wishlist.deleteMany).toHaveBeenCalledWith({
      where: { userId, productId },
    });
  });

  it('deduplicates merge input and inserts only products returned as active', async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: productId }]);
    const result = await service.merge(userId, {
      productIds: [
        productId,
        productId.toUpperCase(),
        otherProductId,
        'bad-id',
        7,
        null,
        {},
        [productId],
      ],
    });

    expect(result).toEqual({ added: 1 });
    const sql = prisma.$queryRaw.mock.calls[0][0] as Prisma.Sql;
    expect(sql.values).toEqual([productId, otherProductId]);
    expect(sql.text).toContain('ORDER BY "id" ASC');
    expect(sql.text).toContain('FOR SHARE');
    expect(prisma.wishlist.createMany).toHaveBeenCalledWith({
      data: [{ userId, productId }],
      skipDuplicates: true,
    });
  });

  it('reports zero new records on a repeated merge', async () => {
    prisma.$queryRaw.mockResolvedValue([{ id: productId }]);
    prisma.wishlist.createMany.mockResolvedValue({ count: 0 });
    await expect(
      service.merge(userId, { productIds: [productId] }),
    ).resolves.toEqual({ added: 0 });
  });

  it.each([{ productIds: [] }, { productIds: ['invalid', null, 7, {}] }])(
    'skips database access when no valid IDs remain: %j',
    async ({ productIds }) => {
      await expect(service.merge(userId, { productIds })).resolves.toEqual({
        added: 0,
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('does not insert unknown or inactive products', async () => {
    prisma.$queryRaw.mockResolvedValue([]);
    await expect(
      service.merge(userId, { productIds: [productId] }),
    ).resolves.toEqual({ added: 0 });
    expect(prisma.wishlist.createMany).not.toHaveBeenCalled();
  });
});
