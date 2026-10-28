import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { vi, describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { CartController } from './cart.controller.js';
import { CartService } from './cart.service.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';

describe('CartController (e2e)', () => {
  let app: INestApplication;

  const mockCartService = {
    addItem: vi.fn(),
  };
  const mockJwtAuthGuard = { canActivate: vi.fn(() => true) };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [CartController],
      providers: [
        { provide: CartService, useValue: mockCartService },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(mockJwtAuthGuard)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('POST /cart/items returns 400 for invalid quantity', async () => {
    const response = await request(app.getHttpServer())
      .post('/cart/items')
      .send({ productId: '123e4567-e89b-12d3-a456-426614174000', quantity: 0 });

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
});