import { randomUUID } from 'node:crypto';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CreateOrderDto, CreateOrderItemDto } from './create-order.dto.js';

describe('CreateOrderDto', () => {
  const validProductId = '550e8400-e29b-41d4-a716-446655440000';

  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validOrder = {
    customerName: 'Customer',
    customerPhone: '+996700123456',
    paymentMethod: 'CASH_ON_DELIVERY',
    deliveryMethod: 'PICKUP',
    items: [
      {
        productId: validProductId,
        quantity: 1,
      },
    ],
  };

  const validate = (body: Record<string, unknown>) =>
    pipe.transform(body, {
      type: 'body',
      metatype: CreateOrderDto,
    });

  it('accepts a valid order and transforms nested items', async () => {
    const result = await validate(validOrder);

    expect(result).toBeInstanceOf(CreateOrderDto);
    expect(result.items[0]).toBeInstanceOf(CreateOrderItemDto);
  });

  it.each([
    'customerName',
    'customerPhone',
    'paymentMethod',
    'deliveryMethod',
    'items',
  ])('rejects a missing required field: %s', async (field) => {
    const body: Record<string, unknown> = { ...validOrder };
    delete body[field];

    await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each(['customerName', 'customerPhone'])(
    'rejects whitespace-only required field: %s',
    async (field) => {
      await expect(
        validate({ ...validOrder, [field]: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('trims customer name and nested product IDs', async () => {
    const result = await validate({
      ...validOrder,
      customerName: '  Customer  ',
      items: [{ productId: `  ${validProductId}  `, quantity: 1 }],
    });

    expect(result.customerName).toBe('Customer');
    expect(result.items[0].productId).toBe(validProductId);
  });

  it.each([
    ['customerName', 'n'.repeat(121)],
    ['deliveryAddress', 'a'.repeat(501)],
    ['comment', 'c'.repeat(1001)],
  ])('rejects an overlong order field: %s', async (field, value) => {
    await expect(
      validate({ ...validOrder, [field]: value }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts order text fields at their documented limits', async () => {
    await expect(
      validate({
        ...validOrder,
        customerName: 'n'.repeat(120),
        deliveryAddress: 'a'.repeat(500),
        comment: 'c'.repeat(1000),
      }),
    ).resolves.toBeDefined();
  });

  it.each([-1, 0, 1.5, 1001, 99_999_999, 100_000_000, '2', null])(
    'rejects an invalid nested quantity: %j',
    async (quantity) => {
      await expect(
        validate({
          ...validOrder,
          items: [{ productId: validProductId, quantity }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each([1, 1000])(
    'accepts a quantity boundary at the DTO level: %s',
    async (quantity) => {
      await expect(
        validate({
          ...validOrder,
          items: [{ productId: validProductId, quantity }],
        }),
      ).resolves.toBeDefined();
    },
  );

  it('rejects a missing nested quantity', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [{ productId: validProductId }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a missing nested productId', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [{ quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a whitespace-only nested productId', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [{ productId: '   ', quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    'invalid-id',
    '550e8400-e29b-11d4-a716-446655440000',
    '550e8400-e29b-41d4-a716-44665544000',
    '550e8400-e29b-41d4-a716-44665544000g',
    '550E8400-E29B-41D4-A716-446655440000-extra',
    '',
  ])('rejects an invalid product ID: %j', async (productId) => {
    await expect(
      validate({
        ...validOrder,
        items: [{ productId, quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('checks every order item', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [
          { productId: validProductId, quantity: 1 },
          {
            productId: '550e8400-e29b-41d4-a716-446655440001',
            quantity: 0,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an empty items array', async () => {
    await expect(validate({ ...validOrder, items: [] })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects items that are not an array', async () => {
    await expect(
      validate({
        ...validOrder,
        items: { productId: validProductId, quantity: 1 },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an array where an individual item object is expected', async () => {
    await expect(
      validate({ ...validOrder, items: [validOrder.items] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts 50 items and rejects 51 items', async () => {
    const items = Array.from({ length: 51 }, () => ({
      productId: randomUUID(),
      quantity: 1,
    }));

    await expect(
      validate({ ...validOrder, items: items.slice(0, 50) }),
    ).resolves.toMatchObject({ items: items.slice(0, 50) });
    await expect(validate({ ...validOrder, items })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([
    { customerPhone: 'invalid-phone' },
    { customerEmail: 'invalid-email' },
    { paymentMethod: 'UNKNOWN' },
    { deliveryMethod: 'UNKNOWN' },
  ])('rejects invalid customer or delivery fields: %j', async (fields) => {
    await expect(validate({ ...validOrder, ...fields })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects a caller-supplied total amount', async () => {
    await expect(
      validate({ ...validOrder, totalAmount: 1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a caller-supplied item price', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [
          {
            productId: validProductId,
            quantity: 1,
            unitPrice: 1,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each(['deliveryAddress', 'comment'])(
    'rejects whitespace-only optional field: %s',
    async (field) => {
      await expect(
        validate({
          ...validOrder,
          [field]: ' \t\n ',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('rejects a blank customer email', async () => {
    await expect(
      validate({
        ...validOrder,
        customerEmail: '   ',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('trims optional order text fields', async () => {
    const result = await validate({
      ...validOrder,
      deliveryAddress: '  Bishkek  ',
      comment: '  Call before delivery  ',
    });

    expect(result.deliveryAddress).toBe('Bishkek');
    expect(result.comment).toBe('Call before delivery');
  });

  it('rejects a caller-supplied currency', async () => {
    await expect(
      validate({ ...validOrder, currency: 'USD' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
