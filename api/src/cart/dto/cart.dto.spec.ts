import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AddCartItemDto } from './add-cart-item.dto.js';
import { UpdateCartItemDto } from './update-cart-item.dto.js';
import { MergeCartDto } from './merge-cart.dto.js';

const productId = '123e4567-e89b-42d3-a456-426614174000';
const maxQuantity = 99_999_999;

const pipe = new ValidationPipe({
  transform: true,
  whitelist: true,
  forbidNonWhitelisted: true,
});

const validateAdd = (quantity: unknown) =>
  pipe.transform(
    { productId, quantity },
    { type: 'body', metatype: AddCartItemDto },
  );

const validateUpdate = (quantity: unknown) =>
  pipe.transform({ quantity }, { type: 'body', metatype: UpdateCartItemDto });

const validateMerge = (quantity: unknown) =>
  pipe.transform(
    { items: [{ productId, quantity }] },
    { type: 'body', metatype: MergeCartDto },
  );

describe.each([
  { name: 'AddCartItemDto', validate: validateAdd },
  { name: 'UpdateCartItemDto', validate: validateUpdate },
  { name: 'MergeCartDto', validate: validateMerge },
])('$name quantity validation', ({ validate }) => {
  it.each([1, maxQuantity])('accepts valid quantity %s', async (quantity) => {
    await expect(validate(quantity)).resolves.toBeDefined();
  });

  it.each([0, -1, maxQuantity + 1, 1.5, '2', null])(
    'rejects invalid quantity %s',
    async (quantity) => {
      await expect(validate(quantity)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    },
  );
});

describe('Cart product ID and nested validation', () => {
  it('rejects invalid product ID when adding', async () => {
    await expect(
      pipe.transform(
        { productId: 'invalid-id', quantity: 1 },
        { type: 'body', metatype: AddCartItemDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid product ID when merging', async () => {
    await expect(
      pipe.transform(
        {
          items: [{ productId: 'invalid-id', quantity: 1 }],
        },
        { type: 'body', metatype: MergeCartDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('allows an empty merge array', async () => {
    await expect(
      pipe.transform({ items: [] }, { type: 'body', metatype: MergeCartDto }),
    ).resolves.toBeDefined();
  });

  it('rejects non-array merge items', async () => {
    await expect(
      pipe.transform(
        { items: 'invalid' },
        { type: 'body', metatype: MergeCartDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
