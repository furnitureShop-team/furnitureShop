import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { parseTrustProxy } from '../src/common/proxy/trust-proxy.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { configureStaticAssets } from '../src/common/utils/static-assets.js';
import { createHash, randomUUID } from 'node:crypto';
import helmet from 'helmet';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolvePublicAssetPath } from '../src/common/utils/public-assets.js';

describe('API (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const nestApp =
      moduleFixture.createNestApplication<NestExpressApplication>();
    nestApp.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

    nestApp.use(
      helmet({
        crossOriginResourcePolicy: {
          policy: 'cross-origin',
        },
      }),
    );

    configureStaticAssets(nestApp);

    configureApp(nestApp);

    await nestApp.init();
    app = nestApp;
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

  it('returns an empty page for an unknown category slug and overflowing skip', async () => {
    const categorySlug = `task-176-missing-${randomUUID()}`;

    const response = await request(app!.getHttpServer())
      .get('/products')
      .query({ categorySlug, page: '1e308', limit: '100' })
      .expect(200);

    expect(response.body).toMatchObject({
      data: [],
      total: 0,
      page: 1e308,
      limit: 100,
      totalPages: 0,
    });
  });

  it('returns 400 for an existing category slug and overflowing skip', async () => {
    const prisma = app!.get(PrismaService);
    const categorySlug = `task-176-existing-${randomUUID()}`;

    const category = await prisma.category.create({
      data: {
        name: `Task 176 category ${randomUUID()}`,
        slug: categorySlug,
      },
    });

    try {
      const response = await request(app!.getHttpServer())
        .get('/products')
        .query({ categorySlug, page: '1e308', limit: '100' })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        message: 'Invalid request data',
      });
    } finally {
      await prisma.category.delete({
        where: { id: category.id },
      });
    }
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

  describe('Static demo files (Task-127 [T-02, B-08])', () => {
    it('serves uploaded images with security headers for cross-origin storefronts', async () => {
      const filename = `${randomUUID()}.webp`;
      const filePath = resolvePublicAssetPath('uploads', 'banners', filename);
      await mkdir(resolvePublicAssetPath('uploads', 'banners'), {
        recursive: true,
      });
      const bytes = await readFile(
        resolvePublicAssetPath('demo', 'banner.webp'),
      );

      try {
        await writeFile(filePath, bytes, { flag: 'wx' });
        const response = await request(app!.getHttpServer())
          .get(`/static/uploads/banners/${filename}`)
          .set('Origin', 'https://storefront.example.test')
          .expect(200)
          .expect('Content-Type', /image\/webp/)
          .expect('X-Content-Type-Options', 'nosniff')
          .expect('Cross-Origin-Resource-Policy', 'cross-origin');

        expect(response.headers['content-security-policy']).toBeTruthy();
        expect(response.body).toEqual(bytes);
      } finally {
        await rm(filePath, { force: true });
      }
    });

    it('serves an existing demo file with the correct content type', async () => {
      const response = await request(app!.getHttpServer())
        .get('/static/demo/sofa.webp')
        .expect(200)
        .expect('Content-Type', /image\/webp/)
        .expect('X-Content-Type-Options', 'nosniff')
        .expect('Cross-Origin-Resource-Policy', 'cross-origin');

      expect(response.body.length).toBeGreaterThan(0);
      expect(response.headers['content-security-policy']).toBeTruthy();
    });

    it('returns the standard 404 response for a missing demo file', async () => {
      const path = '/static/demo/task-127-missing-file.webp';

      const response = await request(app!.getHttpServer())
        .get(path)
        .expect(404);

      expect(response.body).toMatchObject({
        statusCode: 404,
        path,
        timestamp: expect.any(String),
      });
    });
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

  describe('Trusted proxy and login rate-limit spoofing protection (Task-116 [B-20])', () => {
    it('ignores spoofed X-Forwarded-For by default and throttles repeated login attempts', async () => {
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const response = await request(app!.getHttpServer())
          .post('/auth/login')
          .set('X-Forwarded-For', `198.51.100.${attempt}`)
          .send({
            email: 'nonexistent@example.com',
            password: 'wrong-password',
          });

        expect(response.status).toBe(401);
      }

      const throttledResponse = await request(app!.getHttpServer())
        .post('/auth/login')
        .set('X-Forwarded-For', '198.51.100.99')
        .send({
          email: 'nonexistent@example.com',
          password: 'wrong-password',
        });

      expect(throttledResponse.status).toBe(429);
    });
  });

  it('POST /auth/logout revokes supplied sessions and leaves unrelated sessions active', async () => {
    const prisma = app!.get(PrismaService);
    const suffix = randomUUID();
    const user = await prisma.user.create({
      data: {
        email: `task-185-${suffix}@example.test`,
        username: `task-185-${suffix}`,
        password: 'unused-test-password',
      },
    });

    const activeTokenA = `active-token-a-${suffix}`;
    const activeTokenB = `active-token-b-${suffix}`;
    const expiredToken = `expired-token-${suffix}`;
    const alreadyRevokedToken = `revoked-token-${suffix}`;
    const unrelatedToken = `unrelated-token-${suffix}`;
    const alreadyRevokedAt = new Date(Date.now() - 60_000);

    const hashToken = (token: string) =>
      createHash('sha256').update(token).digest('hex');

    try {
      await prisma.refreshToken.createMany({
        data: [
          {
            tokenHash: hashToken(activeTokenA),
            userId: user.id,
            expiresAt: new Date(Date.now() + 60_000),
          },
          {
            tokenHash: hashToken(activeTokenB),
            userId: user.id,
            expiresAt: new Date(Date.now() + 60_000),
          },
          {
            tokenHash: hashToken(expiredToken),
            userId: user.id,
            expiresAt: new Date(Date.now() - 60_000),
          },
          {
            tokenHash: hashToken(alreadyRevokedToken),
            userId: user.id,
            expiresAt: new Date(Date.now() + 60_000),
            revokedAt: alreadyRevokedAt,
          },
          {
            tokenHash: hashToken(unrelatedToken),
            userId: user.id,
            expiresAt: new Date(Date.now() + 60_000),
          },
        ],
      });

      const cookie = [
        `refresh_token=${activeTokenA}`,
        `refresh_token=${activeTokenB}`,
        `refresh_token=${activeTokenA}`,
        `refresh_token=${expiredToken}`,
        `refresh_token=${alreadyRevokedToken}`,
        `refresh_token=invalid-${suffix}`,
      ].join('; ');

      const server = app!.getHttpServer();

      await request(server)
        .post('/auth/logout')
        .set('Cookie', cookie)
        .expect(204);

      await request(server)
        .post('/auth/logout')
        .set('Cookie', cookie)
        .expect(204);

      const sessions = await prisma.refreshToken.findMany({
        where: { userId: user.id },
        select: { tokenHash: true, revokedAt: true },
      });
      const revokedAtByHash = new Map(
        sessions.map((session) => [session.tokenHash, session.revokedAt]),
      );

      expect(revokedAtByHash.get(hashToken(activeTokenA))).toEqual(
        expect.any(Date),
      );
      expect(revokedAtByHash.get(hashToken(activeTokenB))).toEqual(
        expect.any(Date),
      );
      expect(revokedAtByHash.get(hashToken(expiredToken))).toEqual(
        expect.any(Date),
      );
      expect(revokedAtByHash.get(hashToken(alreadyRevokedToken))).toEqual(
        alreadyRevokedAt,
      );
      expect(revokedAtByHash.get(hashToken(unrelatedToken))).toBeNull();
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });
});
