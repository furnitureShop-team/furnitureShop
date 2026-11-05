import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CreateProductDto } from './create-product.dto.js';

describe('CreateProductDto', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validProduct = {
    name: 'Office chair',
    slug: 'office-chair-123',
    price: 100,
    categoryId: 'category-id',
    stock: 0,
  };

  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, {
      type: 'body',
      metatype: CreateProductDto,
    });

  it('accepts a valid product', async () => {
    await expect(validate(validProduct)).resolves.toBeInstanceOf(
      CreateProductDto,
    );
  });

  it.each(['name', 'slug', 'price', 'categoryId'])(
    'rejects a missing required field: %s',
    async (field) => {
      const body: Record<string, unknown> = { ...validProduct };
      delete body[field];

      await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each(['name', 'slug', 'categoryId'])(
    'rejects whitespace-only required field: %s',
    async (field) => {
      await expect(
        validate({ ...validProduct, [field]: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('trims product names, slugs, descriptions and category IDs', async () => {
    const result = await validate({
      ...validProduct,
      name: '  Office chair  ',
      slug: '  office-chair-123  ',
      description: '  Comfortable chair  ',
      categoryId: '  category-id  ',
    });

    expect(result).toMatchObject({
      name: 'Office chair',
      slug: 'office-chair-123',
      description: 'Comfortable chair',
      categoryId: 'category-id',
    });
  });

  it('enforces the product description length limit', async () => {
    await expect(
      validate({ ...validProduct, description: 'd'.repeat(5000) }),
    ).resolves.toBeDefined();
    await expect(
      validate({ ...validProduct, description: 'd'.repeat(5001) }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('normalizes a three-letter currency code', async () => {
    await expect(
      validate({ ...validProduct, currency: ' kgs ' }),
    ).resolves.toMatchObject({ currency: 'KGS' });
  });

  it.each(['KG', 'US$', 'KGS1', 'US DOLLAR', '', null])(
    'rejects unsupported currency format: %s',
    async (currency) => {
      await expect(
        validate({ ...validProduct, currency }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each(['price', 'oldPrice', 'wholesalePrice'] as const)(
    'rejects invalid values for %s',
    async (field) => {
      const invalidValues = [-1, 0, 100_000_000, 1.234, '100', NaN, Infinity];

      for (const value of invalidValues) {
        await expect(
          validate({ ...validProduct, [field]: value }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    },
  );

  it.each(['price', 'oldPrice', 'wholesalePrice'] as const)(
    'accepts valid boundaries for %s',
    async (field) => {
      for (const value of [0.01, 99_999_999.99]) {
        await expect(
          validate({ ...validProduct, [field]: value }),
        ).resolves.toBeDefined();
      }
    },
  );

  it('rejects null for the required price', async () => {
    await expect(
      validate({ ...validProduct, price: null }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows optional prices to be omitted or null', async () => {
    await expect(validate(validProduct)).resolves.toBeDefined();

    await expect(
      validate({
        ...validProduct,
        oldPrice: null,
        wholesalePrice: null,
      }),
    ).resolves.toBeDefined();
  });

  it.each([
    '',
    'office chair',
    'Office-Chair',
    'office/chair',
    'кресло',
    '-chair',
    'chair-',
    'chair--blue',
    'a'.repeat(256),
    null,
    123,
  ])('rejects an invalid slug: %j', async (slug) => {
    await expect(validate({ ...validProduct, slug })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each(['chair', 'chair-123', 'office-chair-123'])(
    'accepts a valid slug: %s',
    async (slug) => {
      await expect(validate({ ...validProduct, slug })).resolves.toBeDefined();
    },
  );

  it.each([-1, 1.5, 100_000_000, '2', null])(
    'rejects an invalid stock: %j',
    async (stock) => {
      await expect(validate({ ...validProduct, stock })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );

  it.each([0, 99_999_999])(
    'accepts a valid stock boundary: %s',
    async (stock) => {
      await expect(validate({ ...validProduct, stock })).resolves.toBeDefined();
    },
  );

  it('allows stock to be omitted', async () => {
    const { stock: _stock, ...body } = validProduct;

    await expect(validate(body)).resolves.toBeDefined();
  });

  it('rejects unknown fields', async () => {
    await expect(
      validate({ ...validProduct, unknownField: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
