import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import {
  CreateFinanceEntryDto,
  UpdateFinanceEntryDto,
} from './finance-entry.dto.js';

const valid = {
  type: 'EXPENSE',
  amount: '12500.50',
  description: '  Аренда склада  ',
  occurredOn: '2026-12-05',
};

const propertiesWithErrors = async (body: Record<string, unknown>) =>
  (await validate(plainToInstance(CreateFinanceEntryDto, body))).map(
    (error) => error.property,
  );

describe('CreateFinanceEntryDto', () => {
  it('accepts a valid entry and trims the description', async () => {
    const dto = plainToInstance(CreateFinanceEntryDto, valid);
    await expect(validate(dto)).resolves.toEqual([]);
    expect(dto.description).toBe('Аренда склада');
  });

  it('accepts amounts sent as numbers', async () => {
    await expect(
      propertiesWithErrors({ ...valid, amount: 1500 }),
    ).resolves.toEqual([]);
  });

  it.each(['0', '0.00', '-5', '1.234', '12345678901', 'abc'])(
    'rejects amount %s',
    async (amount) => {
      await expect(propertiesWithErrors({ ...valid, amount })).resolves.toEqual(
        ['amount'],
      );
    },
  );

  it('rejects an empty description, unknown type and wrong date', async () => {
    await expect(
      propertiesWithErrors({
        ...valid,
        type: 'TRANSFER',
        description: '   ',
        occurredOn: '05.12.2026',
      }),
    ).resolves.toEqual(['type', 'description', 'occurredOn']);
  });

  it('allows partial updates', async () => {
    await expect(
      validate(plainToInstance(UpdateFinanceEntryDto, { amount: '10' })),
    ).resolves.toEqual([]);
  });
});
