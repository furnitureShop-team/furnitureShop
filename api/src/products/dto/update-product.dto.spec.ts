import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { UpdateProductDto } from './update-product.dto.js';

describe('UpdateProductDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, {
      type: 'body',
      metatype: UpdateProductDto,
    });

  it('accepts an empty update', async () => {
    await expect(validate({})).resolves.toBeInstanceOf(UpdateProductDto);
  });

  it('accepts a single field without requiring other fields', async () => {
    await expect(validate({ price: 150 })).resolves.toMatchObject({
      price: 150,
    });
  });

  it('trims and validates a partial currency update', async () => {
    await expect(validate({ currency: ' usd ' })).resolves.toMatchObject({
      currency: 'USD',
    });
    await expect(validate({ currency: 'US DOLLAR' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each(['price', 'oldPrice', 'wholesalePrice'] as const)(
    'inherits price restrictions for %s',
    async (field) => {
      for (const value of [-1, 0, 100_000_000, 1.234, '100']) {
        await expect(validate({ [field]: value })).rejects.toBeInstanceOf(
          BadRequestException,
        );
      }

      for (const value of [0.01, 99_999_999.99]) {
        await expect(validate({ [field]: value })).resolves.toBeDefined();
      }
    },
  );

  it.each(['name', 'slug', 'price', 'stock', 'categoryId', 'currency'])(
    'rejects null for %s',
    async (field) => {
      await expect(validate({ [field]: null })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it('allows nullable prices to be cleared', async () => {
    await expect(
      validate({
        oldPrice: null,
        wholesalePrice: null,
      }),
    ).resolves.toMatchObject({
      oldPrice: null,
      wholesalePrice: null,
    });
  });

  it.each([
    '',
    'office chair',
    'Office',
    'chair/123',
    '-chair',
    'chair-',
    'chair--blue',
    'a'.repeat(256),
  ])('rejects an invalid slug: %j', async (slug) => {
    await expect(validate({ slug })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('accepts a valid slug update', async () => {
    await expect(
      validate({ slug: 'new-office-chair-123' }),
    ).resolves.toBeDefined();
  });

  it.each([-1, 1.5, 100_000_000, '2'])(
    'rejects an invalid stock: %j',
    async (stock) => {
      await expect(validate({ stock })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it.each([0, 99_999_999])(
    'accepts a valid stock boundary: %s',
    async (stock) => {
      await expect(validate({ stock })).resolves.toBeDefined();
    },
  );
});
