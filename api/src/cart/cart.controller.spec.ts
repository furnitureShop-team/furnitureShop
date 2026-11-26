import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { ExecutionContext, INestApplication } from '@nestjs/common';
import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
} from 'vitest';
import request from 'supertest';
import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { configureApp } from '../configure-app.js';

describe('CartController (e2e)', () => {
  let app: INestApplication;

  const mockCartService = {
    addItem: vi.fn(),
    mergeGuestCart: vi.fn().mockResolvedValue({ items: [] }),
  };
  const mockJwtAuthGuard = {
    canActivate(context: ExecutionContext) {
      context.switchToHttp().getRequest().user = { id: 'cart-user' };
      return true;
    },
  };
  const productId = '123e4567-e89b-42d3-a456-426614174000';
  const item = { productId, quantity: 1 };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [CartController],
      providers: [{ provide: CartService, useValue: mockCartService }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(mockJwtAuthGuard)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /cart/items returns 400 for invalid quantity', async () => {
    const response = await request(app.getHttpServer())
      .post('/cart/items')
      .send({ productId, quantity: 0 });

    expect(response.status).toBe(400);
    expect(response.body.message).toContain('Quantity must be at least 1');
  });

  it('POST /cart/items returns 400 for invalid UUID', async () => {
    const response = await request(app.getHttpServer())
      .post('/cart/items')
      .send({ productId: 'invalid-id', quantity: 1 });

    expect(response.status).toBe(400);
    expect(response.body.message).toContain('Invalid product ID format');
  });

  it.each([0, -1, 1.5, '2', null, 1001, 99_999_999])(
    'rejects cart merge quantity %j before calling the service',
    async (quantity) => {
      await request(app.getHttpServer())
        .post('/cart/merge')
        .send({ items: [{ ...item, quantity }] })
        .expect(400);

      expect(mockCartService.mergeGuestCart).not.toHaveBeenCalled();
    },
  );

  it.each([
    { name: 'an invalid UUID', items: [{ ...item, productId: 'invalid-id' }] },
    {
      name: 'a UUID of another version',
      items: [{ ...item, productId: '123e4567-e89b-12d3-a456-426614174000' }],
    },
    { name: 'a nested array', items: [[item]] },
    { name: 'a missing array', items: null },
    {
      name: '51 items',
      items: Array.from({ length: 51 }, () => ({
        ...item,
        productId: randomUUID(),
      })),
    },
  ])(
    'rejects cart merge with $name before calling the service',
    async ({ items }) => {
      await request(app.getHttpServer())
        .post('/cart/merge')
        .send({ items })
        .expect(400);

      expect(mockCartService.mergeGuestCart).not.toHaveBeenCalled();
    },
  );

  it.each([
    { name: 'no items', items: [] },
    { name: 'quantity 1', items: [item] },
    { name: 'quantity 1000', items: [{ ...item, quantity: 1000 }] },
    {
      name: '50 items',
      items: Array.from({ length: 50 }, () => ({
        ...item,
        productId: randomUUID(),
      })),
    },
  ])('accepts cart merge with $name', async ({ items }) => {
    await request(app.getHttpServer())
      .post('/cart/merge')
      .send({ items })
      .expect(201);

    expect(mockCartService.mergeGuestCart).toHaveBeenCalledExactlyOnceWith(
      'cart-user',
      { items },
    );
  });
});
