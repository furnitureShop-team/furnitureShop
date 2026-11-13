import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('API (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();

    configureApp(app);

    await app.init();
  });

  afterAll(async () => {
    if (!app) {
      return;
    }

    const prisma = app.get(PrismaService);

    try {
      await app.close();
    } finally {
      await prisma.$disconnect();
    }
  });

  it('GET /categories returns 200 and an array', async () => {
    const response = await request(app!.getHttpServer())
      .get('/categories')
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
  });

  it('POST /orders rejects an invalid payload with the standard error response', async () => {
    const response = await request(app!.getHttpServer())
      .post('/orders')
      .send({ invalidField: 'unknown' })
      .expect(400);

    expect(response.body).toMatchObject({
      statusCode: 400,
      path: '/orders',
      timestamp: expect.any(String),
    });

    expect(Array.isArray(response.body.message)).toBe(true);

    expect(response.body.message).toContain(
      'property invalidField should not exist',
    );
  });

  describe('Product mutations authorization (Task-081 [S-06])', () => {
    it.each([
      ['post', '/products'],
      ['patch', '/products/demo-item'],
      ['delete', '/products/demo-item'],
      ['post', '/products/demo-item/images'],
    ] as const)(
      '%s %s without token returns 401 Unauthorized',
      async (method, url) => {
        await request(app!.getHttpServer())[method](url).send({}).expect(401);
      },
    );
  });

  describe('Category and banner mutations authorization (Task-126 [T-02])', () => {
    it.each([
      ['post', '/categories'],
      ['patch', '/categories/demo-item'],
      ['delete', '/categories/demo-item'],
      ['post', '/banners'],
      ['patch', '/banners/demo-item'],
      ['delete', '/banners/demo-item'],
    ] as const)(
      '%s %s without token returns 401 Unauthorized',
      async (method, url) => {
        await request(app!.getHttpServer())[method](url).send({}).expect(401);
      },
    );
  });
});
