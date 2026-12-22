import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { configureApp } from '../src/configure-app.js';
import { OrdersModule } from '../src/orders/orders.module.js';
import { OrdersService } from '../src/orders/orders.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ProductsModule } from '../src/products/products.module.js';
import { ProductsService } from '../src/products/products.service.js';

describe('Business request validation over HTTP', () => {
  let app: INestApplication;
  let adminToken: string;

  const orders = {
    create: vi.fn().mockResolvedValue({
      id: 'accepted-order',
    }),
  };

  const products = {
    create: vi.fn().mockResolvedValue({
      id: 'accepted-product',
    }),
  };

  const prisma = {
    user: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'validation-admin',
        role: Role.ADMIN,
        authVersion: 0,
      }),
    },
  };

  const productId = '123e4567-e89b-42d3-a456-426614174000';
  const validOrder = {
    customerName: 'Test customer',
    customerPhone: '+996700123456',
    paymentMethod: 'CASH_ON_DELIVERY',
    deliveryMethod: 'PICKUP',
    items: [
      {
        productId,
        quantity: 1,
      },
    ],
  };

  const validProduct = {
    name: 'Test chair',
    slug: 'test-chair',
    price: 100,
    categoryId: 'category-1',
    stock: 0,
  };

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [OrdersModule, ProductsModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideProvider(OrdersService)
      .useValue(orders)
      .overrideProvider(ProductsService)
      .useValue(products)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);

    await app.init();

    adminToken = await app.get(JwtService).signAsync({
      sub: 'validation-admin',
      tokenUse: 'access',
      authVersion: 0,
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  function expectValidationError(
    body: Record<string, unknown>,
    path: string,
    expectedMessage: string,
  ) {
    expect(body).toMatchObject({
      statusCode: 400,
      path,
      timestamp: expect.any(String),
    });

    expect(body.message).toEqual(
      expect.arrayContaining([expect.stringContaining(expectedMessage)]),
    );
  }

  it.each([
    {
      name: 'empty items',
      patch: { items: [] },
      field: 'items',
    },
    {
      name: 'items must be an array',
      patch: { items: 'invalid' },
      field: 'items',
    },
    {
      name: 'zero quantity',
      patch: {
        items: [{ productId, quantity: 0 }],
      },
      field: 'Quantity must be greater than or equal to 1',
    },
    {
      name: 'fractional quantity',
      patch: {
        items: [{ productId, quantity: 1.5 }],
      },
      field: 'quantity',
    },
    {
      name: 'string quantity',
      patch: {
        items: [{ productId, quantity: '2' }],
      },
      field: 'quantity',
    },
    ...[1001, 99_999_999, 100_000_000].map((quantity) => ({
      name: `quantity ${quantity} exceeds the upper bound`,
      patch: { items: [{ productId, quantity }] },
      field: 'Quantity must not exceed 1000',
    })),
    {
      name: 'malformed UUID',
      patch: { items: [{ productId: 'invalid-id', quantity: 1 }] },
      field: 'Invalid product ID format',
    },
    {
      name: 'UUID of another version',
      patch: {
        items: [
          { productId: '123e4567-e89b-12d3-a456-426614174000', quantity: 1 },
        ],
      },
      field: 'Invalid product ID format',
    },
    {
      name: 'an array in place of an item',
      patch: { items: [validOrder.items] },
      field: 'each value in items must be an object',
    },
    {
      name: '51 items',
      patch: {
        items: Array.from({ length: 51 }, () => ({
          productId: randomUUID(),
          quantity: 1,
        })),
      },
      field: 'items must contain no more than 50 elements',
    },
    {
      name: 'unknown nested property',
      patch: {
        items: [
          {
            productId,
            quantity: 1,
            unexpectedField: true,
          },
        ],
      },
      field: 'unexpectedField',
    },
  ])('rejects an order with $name', async ({ patch, field }) => {
    const response = await request(app.getHttpServer())
      .post('/orders')
      .send({ ...validOrder, ...patch })
      .expect(400);

    expectValidationError(response.body, '/orders', field);
    expect(orders.create).not.toHaveBeenCalled();
  });

  it('accepts a valid order and reaches the service', async () => {
    await request(app.getHttpServer())
      .post('/orders')
      .send(validOrder)
      .expect(201)
      .expect({ id: 'accepted-order' });

    expect(orders.create).toHaveBeenCalledOnce();
  });

  it.each([
    {
      field: 'price',
      expectedMessage: 'Product price must not exceed 99999999.99',
    },
    {
      field: 'oldPrice',
      expectedMessage: 'Product old price must not exceed 99999999.99',
    },
    {
      field: 'wholesalePrice',
      expectedMessage: 'Product Wholesale price must not exceed 99999999.99',
    },
  ] as const)(
    'rejects $field above Decimal(10,2)',
    async ({ field, expectedMessage }) => {
      const response = await request(app.getHttpServer())
        .post('/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          ...validProduct,
          [field]: 100_000_000,
        })
        .expect(400);

      expectValidationError(response.body, '/products', expectedMessage);

      expect(products.create).not.toHaveBeenCalled();
    },
  );

  it.each([
    { name: 'null price', price: null },
    { name: 'string price', price: '100' },
    { name: 'too many decimal places', price: 1.234 },
  ])('rejects a product with $name', async ({ price }) => {
    const response = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validProduct, price })
      .expect(400);

    expectValidationError(response.body, '/products', 'price');
    expect(products.create).not.toHaveBeenCalled();
  });

  it.each(['price', 'oldPrice', 'wholesalePrice'] as const)(
    'accepts the maximum Decimal(10,2) value for %s',
    async (field) => {
      await request(app.getHttpServer())
        .post('/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          ...validProduct,
          [field]: 99_999_999.99,
        })
        .expect(201)
        .expect({ id: 'accepted-product' });

      expect(products.create).toHaveBeenCalledOnce();
    },
  );
});
