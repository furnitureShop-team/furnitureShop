import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FinanceEntryType, Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { FinanceService } from './finance.service.js';

const row = {
  id: 'entry-1',
  type: FinanceEntryType.EXPENSE,
  amount: new Prisma.Decimal('12500.5'),
  description: 'Аренда склада',
  occurredOn: new Date('2026-12-05T00:00:00.000Z'),
  createdAt: new Date('2026-12-05T10:00:00.000Z'),
  updatedAt: new Date('2026-12-05T10:00:00.000Z'),
  createdBy: { id: 'admin', username: 'admin', displayName: null },
};

describe('FinanceService', () => {
  const prisma = {
    financeEntry: {
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      findUnique: vi.fn(),
    },
  };
  const service = new FinanceService(prisma as unknown as PrismaService);

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.financeEntry.findMany.mockResolvedValue([row]);
    prisma.financeEntry.count.mockResolvedValue(1);
    prisma.financeEntry.groupBy.mockResolvedValue([
      { type: 'INCOME', _sum: { amount: new Prisma.Decimal('3000') } },
      { type: 'EXPENSE', _sum: { amount: new Prisma.Decimal('12500.5') } },
    ]);
  });

  it('lists entries of a period with totals of both types', async () => {
    const result = await service.findAll({
      from: '2026-12-01',
      to: '2026-12-31',
      type: FinanceEntryType.EXPENSE,
      page: 1,
      limit: 25,
    });

    expect(result).toEqual({
      data: [
        {
          ...row,
          amount: '12500.50',
          occurredOn: '2026-12-05',
        },
      ],
      total: 1,
      page: 1,
      limit: 25,
      totalPages: 1,
      totals: { income: '3000.00', expenses: '12500.50', balance: '-9500.50' },
    });

    const period = {
      gte: new Date('2026-12-01T00:00:00.000Z'),
      lte: new Date('2026-12-31T00:00:00.000Z'),
    };
    expect(prisma.financeEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { occurredOn: period, type: FinanceEntryType.EXPENSE },
        orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }],
        skip: 0,
        take: 25,
      }),
    );
    // Totals ignore the type filter
    expect(prisma.financeEntry.groupBy).toHaveBeenCalledWith({
      by: ['type'],
      where: { occurredOn: period },
      _sum: { amount: true },
    });
  });

  it('rejects a reversed period', async () => {
    await expect(
      service.findAll({
        from: '2026-12-31',
        to: '2026-12-01',
        page: 1,
        limit: 25,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates an entry for the signed-in admin', async () => {
    prisma.financeEntry.create.mockResolvedValue(row);

    await expect(
      service.create(
        {
          type: FinanceEntryType.EXPENSE,
          amount: '12500.5',
          description: 'Аренда склада',
          occurredOn: '2026-12-05',
        },
        'admin',
      ),
    ).resolves.toMatchObject({ amount: '12500.50', occurredOn: '2026-12-05' });

    expect(prisma.financeEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          type: FinanceEntryType.EXPENSE,
          amount: new Prisma.Decimal('12500.5'),
          description: 'Аренда склада',
          occurredOn: new Date('2026-12-05T00:00:00.000Z'),
          createdById: 'admin',
        },
      }),
    );
  });

  it('updates only the given fields', async () => {
    prisma.financeEntry.findUnique.mockResolvedValue({ id: 'entry-1' });
    prisma.financeEntry.update.mockResolvedValue({
      ...row,
      amount: new Prisma.Decimal('99'),
    });

    await expect(
      service.update('entry-1', { amount: '99' }),
    ).resolves.toMatchObject({ amount: '99.00' });
    expect(prisma.financeEntry.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'entry-1' },
        data: {
          type: undefined,
          amount: new Prisma.Decimal('99'),
          description: undefined,
          occurredOn: undefined,
        },
      }),
    );
  });

  it('returns 404 for unknown entries', async () => {
    prisma.financeEntry.findUnique.mockResolvedValue(null);

    await expect(service.update('missing', {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.remove('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.financeEntry.delete).not.toHaveBeenCalled();
  });

  it('deletes an entry', async () => {
    prisma.financeEntry.findUnique.mockResolvedValue({ id: 'entry-1' });

    await service.remove('entry-1');
    expect(prisma.financeEntry.delete).toHaveBeenCalledWith({
      where: { id: 'entry-1' },
    });
  });
});
