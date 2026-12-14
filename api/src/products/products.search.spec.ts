import 'reflect-metadata';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '@prisma/client';
import { ProductsService } from './products.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

describe('ProductsService public search', () => {
  const findMany = vi.fn();
  const count = vi.fn();
  const transaction = vi.fn();

  const service = new ProductsService({
    product: { findMany, count },
    $transaction: transaction,
  } as unknown as PrismaService);

  beforeEach(() => {
    vi.resetAllMocks();
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(0);
    transaction.mockResolvedValue([[], 0]);
  });

  it('combines literal search with category and flag filters', async () => {
    await service.findAll({
      search: '%_\\x',
      categorySlug: 'chairs',
      sale: true,
      new: false,
      hit: true,
      page: 2,
      limit: 10,
      locale: 'ky',
    });

    const args = findMany.mock.calls[0][0];
    const contains = '\\%\\_\\\\x';

    expect(args).toMatchObject({
      skip: 10,
      take: 10,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      where: {
        isActive: true,
        isSale: true,
        isNew: false,
        isHit: true,
        OR: [
          { category: { is: { slug: 'chairs' } } },
          { category: { is: { parent: { is: { slug: 'chairs' } } } } },
        ],
        AND: {
          OR: [
            { name: { contains, mode: 'insensitive' } },
            { nameKy: { contains, mode: 'insensitive' } },
            { nameEn: { contains, mode: 'insensitive' } },
            { slug: { contains, mode: 'insensitive' } },
          ],
        },
      },
    });
    expect(count.mock.calls[0][0].where).toBe(args.where);
    expect(transaction).toHaveBeenCalledWith(expect.any(Array), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  });

  it('preserves the existing query when search is omitted', async () => {
    await service.findAll({ categoryId: 'chairs' });

    expect(findMany.mock.calls[0][0].where).toEqual({
      isActive: true,
      OR: [{ categoryId: 'chairs' }, { category: { parentId: 'chairs' } }],
    });
  });

  it('combines search with categoryId without losing category constraints', async () => {
    await service.findAll({ categoryId: 'chairs', search: 'sofa' });

    expect(findMany.mock.calls[0][0].where).toMatchObject({
      isActive: true,
      OR: [{ categoryId: 'chairs' }, { category: { parentId: 'chairs' } }],
      AND: { OR: expect.any(Array) },
    });
  });
});
