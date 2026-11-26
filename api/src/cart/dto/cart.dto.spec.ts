import { randomUUID } from 'node:crypto';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AddCartItemDto } from './add-cart-item.dto.js';
import { UpdateCartItemDto } from './update-cart-item.dto.js';
import { MergeCartDto } from './merge-cart.dto.js';

const productId = '123e4567-e89b-42d3-a456-426614174000';
const maxCartItemQuantity = 99_999_999;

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

const validateMergeItems = (items: unknown) =>
  pipe.transform({ items }, { type: 'body', metatype: MergeCartDto });

const validateMerge = (quantity: unknown) =>
  validateMergeItems([{ productId, quantity }]);

describe.each([
  {
    name: 'AddCartItemDto',
    validate: validateAdd,
    maxQuantity: maxCartItemQuantity,
  },
  {
    name: 'UpdateCartItemDto',
    validate: validateUpdate,
    maxQuantity: maxCartItemQuantity,
  },
  { name: 'MergeCartDto', validate: validateMerge, maxQuantity: 1000 },
])('$name quantity validation', ({ validate, maxQuantity }) => {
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

  it.each(['invalid-id', '123e4567-e89b-12d3-a456-426614174000'])(
    'rejects a product ID that is not UUID v4 when merging: %s',
    async (invalidId) => {
      await expect(
        validateMergeItems([{ productId: invalidId, quantity: 1 }]),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('allows an empty merge array', async () => {
    await expect(validateMergeItems([])).resolves.toMatchObject({ items: [] });
  });

  it('rejects non-array merge items', async () => {
    await expect(validateMergeItems('invalid')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('accepts 50 merge items with UUID v4 and rejects 51 items', async () => {
    const items = Array.from({ length: 51 }, () => ({
      productId: randomUUID(),
      quantity: 1,
    }));

    await expect(validateMergeItems(items.slice(0, 50))).resolves.toMatchObject(
      {
        items: items.slice(0, 50),
      },
    );
    await expect(validateMergeItems(items)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([
    { name: 'null', item: null },
    { name: 'a string', item: productId },
    { name: 'an empty array', item: [] },
    { name: 'a nested array', item: [{ productId, quantity: 1 }] },
    { name: 'an object with missing fields', item: {} },
  ])('rejects $name instead of a valid merge item', async ({ item }) => {
    await expect(validateMergeItems([item])).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
