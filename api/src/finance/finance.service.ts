import { BadRequestException, Injectable } from '@nestjs/common';
import { FinanceEntryType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import {
  createPaginatedResult,
  getPaginationArgs,
} from '../common/utils/pagination.util.js';
import type {
  CreateFinanceEntryDto,
  FinanceEntriesQueryDto,
  UpdateFinanceEntryDto,
} from './dto/finance-entry.dto.js';

const entrySelect = {
  id: true,
  type: true,
  amount: true,
  description: true,
  occurredOn: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, username: true, displayName: true } },
} satisfies Prisma.FinanceEntrySelect;

type EntryRow = Prisma.FinanceEntryGetPayload<{ select: typeof entrySelect }>;

/** DATE columns come back as UTC midnight. */
const toDate = (date: string) => new Date(`${date}T00:00:00.000Z`);
const toDateString = (date: Date) => date.toISOString().slice(0, 10);

function toResponse(entry: EntryRow) {
  return {
    ...entry,
    amount: entry.amount.toFixed(2),
    occurredOn: toDateString(entry.occurredOn),
  };
}

export type FinanceEntryResponse = ReturnType<typeof toResponse>;

/**
 * Manual income and expenses (rent, salaries, advertising, other sales...).
 * They are added to analytics as "other income", "expenses" and net profit.
 */
@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: FinanceEntriesQueryDto) {
    if (query.from && query.to && query.from > query.to) {
      throw new BadRequestException(
        'to must be the same as or later than from',
      );
    }

    const occurredOn =
      query.from || query.to
        ? {
            ...(query.from ? { gte: toDate(query.from) } : {}),
            ...(query.to ? { lte: toDate(query.to) } : {}),
          }
        : undefined;
    const periodWhere: Prisma.FinanceEntryWhereInput = { occurredOn };
    const where: Prisma.FinanceEntryWhereInput = {
      ...periodWhere,
      ...(query.type ? { type: query.type } : {}),
    };

    const [entries, total, sums] = await Promise.all([
      this.prisma.financeEntry.findMany({
        where,
        orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }],
        select: entrySelect,
        ...getPaginationArgs(query),
      }),
      this.prisma.financeEntry.count({ where }),
      // Totals of the whole period, for both types
      this.prisma.financeEntry.groupBy({
        by: ['type'],
        where: periodWhere,
        _sum: { amount: true },
      }),
    ]);

    const sumOf = (type: FinanceEntryType) =>
      new Prisma.Decimal(
        sums.find((group) => group.type === type)?._sum.amount ?? 0,
      );
    const income = sumOf(FinanceEntryType.INCOME);
    const expenses = sumOf(FinanceEntryType.EXPENSE);

    return {
      ...createPaginatedResult(entries.map(toResponse), total, query),
      totals: {
        income: income.toFixed(2),
        expenses: expenses.toFixed(2),
        balance: income.minus(expenses).toFixed(2),
      },
    };
  }

  async create(dto: CreateFinanceEntryDto, userId?: string) {
    const entry = await this.prisma.financeEntry.create({
      data: {
        type: dto.type,
        amount: new Prisma.Decimal(dto.amount),
        description: dto.description,
        occurredOn: toDate(dto.occurredOn),
        createdById: userId ?? null,
      },
      select: entrySelect,
    });
    return toResponse(entry);
  }

  async update(id: string, dto: UpdateFinanceEntryDto) {
    await this.ensureExists(id);

    const entry = await this.prisma.financeEntry.update({
      where: { id },
      data: {
        type: dto.type,
        amount:
          dto.amount === undefined ? undefined : new Prisma.Decimal(dto.amount),
        description: dto.description,
        occurredOn:
          dto.occurredOn === undefined ? undefined : toDate(dto.occurredOn),
      },
      select: entrySelect,
    });
    return toResponse(entry);
  }

  async remove(id: string) {
    await this.ensureExists(id);
    await this.prisma.financeEntry.delete({ where: { id } });
  }

  private async ensureExists(id: string) {
    const entry = await this.prisma.financeEntry.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!entry) throw new ResourceNotFoundException('Finance entry', id);
  }
}
