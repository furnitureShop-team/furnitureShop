import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { FindProductsDto } from './find-products.dto.js';

describe('FindProductsDto sale filter', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validate = (query: Record<string, unknown>): Promise<FindProductsDto> =>
    pipe.transform(query, {
      type: 'query',
      metatype: FindProductsDto,
    });

  it.each([
    ['true', true],
    ['1', true],
    ['false', false],
    ['0', false],
  ] as const)('normalizes sale=%s to %s', async (sale, expected) => {
    const dto = await validate({ sale });

    expect(dto).toBeInstanceOf(FindProductsDto);
    expect(dto.sale).toBe(expected);
  });

  it('leaves sale undefined when the parameter is omitted', async () => {
    const dto = await validate({});

    expect(dto.sale).toBeUndefined();
  });

  const invalidValues: unknown[] = [
    '',
    'yes',
    'no',
    'TRUE',
    'False',
    'null',
    'undefined',
    '2',
    '-1',
    ' true ',
    null,
    1,
    0,
    ['true', 'false'],
    {},
  ];

  it.each(invalidValues.map((sale) => ({ sale })))(
    'rejects invalid sale: $sale',
    async ({ sale }) => {
      await expect(validate({ sale })).rejects.toMatchObject({
        status: 400,
      });
    },
  );
});
