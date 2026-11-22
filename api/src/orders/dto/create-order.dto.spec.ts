import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CreateOrderDto, CreateOrderItemDto } from './create-order.dto.js';

describe('CreateOrderDto', () => {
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
        productId: 'product-id',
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
      items: [{ productId: '  product-id  ', quantity: 1 }],
    });

    expect(result.customerName).toBe('Customer');
    expect(result.items[0].productId).toBe('product-id');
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

  it.each([-1, 0, 1.5, 100_000_000, '2', null])(
    'rejects an invalid nested quantity: %j',
    async (quantity) => {
      await expect(
        validate({
          ...validOrder,
          items: [{ productId: 'product-id', quantity }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it.each([1, 99_999_999])(
    'accepts a quantity boundary at the DTO level: %s',
    async (quantity) => {
      await expect(
        validate({
          ...validOrder,
          items: [{ productId: 'product-id', quantity }],
        }),
      ).resolves.toBeDefined();
    },
  );

  it('rejects a missing nested quantity', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [{ productId: 'product-id' }],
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

  it('checks every order item', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [
          { productId: 'first-product', quantity: 1 },
          { productId: 'second-product', quantity: 0 },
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
        items: { productId: 'product-id', quantity: 1 },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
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
            productId: 'product-id',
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

  it('accepts product ID at maximum DTO length', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [{ productId: 'p'.repeat(255), quantity: 1 }],
      }),
    ).resolves.toBeDefined();
  });

  it('rejects product ID exceeding maximum DTO length', async () => {
    await expect(
      validate({
        ...validOrder,
        items: [{ productId: 'p'.repeat(256), quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a caller-supplied currency', async () => {
    await expect(
      validate({
        ...validOrder,
        currency: 'USD',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
