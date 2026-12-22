import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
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
import { configureApp } from '../configure-app.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WishlistController } from './wishlist.controller.js';
import { WishlistService } from './wishlist.service.js';

describe('Wishlist HTTP contract and access', () => {
  let app: INestApplication;
  let tokens: string[];
  let refreshToken: string;
  let expiredToken: string;
  let deletedUserToken: string;
  const userIds = [randomUUID(), randomUUID()];
  const productId = randomUUID();
  const services = {
    findAll: vi.fn(),
    add: vi.fn(),
    remove: vi.fn(),
    merge: vi.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: randomBytes(48).toString('base64url'),
          signOptions: { expiresIn: '15m' },
        }),
      ],
      controllers: [WishlistController],
      providers: [
        JwtAuthGuard,
        { provide: WishlistService, useValue: services },
        {
          provide: PrismaService,
          useValue: {
            user: {
              findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
                userIds.includes(where.id)
                  ? {
                      id: where.id,
                      role: Role.USER,
                      authVersion: 0,
                    }
                  : null,
              ),
            },
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const jwt = app.get(JwtService);
    tokens = await Promise.all(
      userIds.map((sub) => jwt.signAsync({ sub, tokenUse: 'access' })),
    );
    refreshToken = await jwt.signAsync({
      sub: userIds[0],
      tokenUse: 'refresh',
    });
    expiredToken = await jwt.signAsync(
      { sub: userIds[0], tokenUse: 'access' },
      { expiresIn: -1 },
    );
    deletedUserToken = await jwt.signAsync({
      sub: randomUUID(),
      tokenUse: 'access',
    });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    services.findAll.mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });
    services.add.mockResolvedValue({ productId });
    services.remove.mockResolvedValue({ success: true });
    services.merge.mockResolvedValue({ added: 0 });
  });

  afterAll(async () => {
    await app?.close();
  });

  const call = (method: 'get' | 'put' | 'delete' | 'merge') => {
    const server = request(app.getHttpServer());
    if (method === 'get') return server.get('/wishlist');
    if (method === 'put') return server.put(`/wishlist/${productId}`);
    if (method === 'delete') return server.delete(`/wishlist/${productId}`);
    return server.post('/wishlist/merge').send({ productIds: [] });
  };

  it.each(['get', 'put', 'delete', 'merge'] as const)(
    'rejects guests and invalid tokens on %s',
    async (method) => {
      await call(method).expect(401);
      for (const token of [
        'invalid',
        refreshToken,
        expiredToken,
        deletedUserToken,
      ]) {
        await call(method).set('Authorization', `Bearer ${token}`).expect(401);
      }
      for (const service of Object.values(services))
        expect(service).not.toHaveBeenCalled();
    },
  );

  it('passes validated defaults and the JWT identity to listing', async () => {
    await call('get').set('Authorization', `Bearer ${tokens[0]}`).expect(200);
    expect(services.findAll).toHaveBeenCalledExactlyOnceWith(userIds[0], {
      page: 1,
      limit: 25,
    });
  });

  it.each(['ru', 'ky', 'en'])(
    'accepts locale %s and numeric pagination',
    async (locale) => {
      await call('get')
        .query({ page: 2, limit: 100, locale })
        .set('Authorization', `Bearer ${tokens[0]}`)
        .expect(200);
      expect(services.findAll).toHaveBeenCalledWith(userIds[0], {
        page: 2,
        limit: 100,
        locale,
      });
    },
  );

  it.each([
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: 'bad' },
    { page: 2_147_483_648 },
    { page: ['1', '2'] },
    { limit: 0 },
    { limit: 101 },
    { limit: 1.5 },
    { limit: 'bad' },
    { locale: 'de' },
    { userId: userIds[1] },
  ])('rejects invalid or foreign-user query %j', async (query) => {
    await call('get')
      .query(query)
      .set('Authorization', `Bearer ${tokens[0]}`)
      .expect(400);
    expect(services.findAll).not.toHaveBeenCalled();
  });

  it.each(['put', 'delete'] as const)(
    'validates the UUID and scopes %s to the signed-in user',
    async (method) => {
      await call(method)
        .set('Authorization', `Bearer ${tokens[1]}`)
        .expect(200);
      const operation = method === 'put' ? services.add : services.remove;
      expect(operation).toHaveBeenCalledExactlyOnceWith(userIds[1], productId);

      const server = request(app.getHttpServer());
      const invalid =
        method === 'put'
          ? server.put('/wishlist/not-a-uuid')
          : server.delete('/wishlist/not-a-uuid');
      await invalid.set('Authorization', `Bearer ${tokens[1]}`).expect(400);
      expect(operation).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    { productIds: [] },
    { productIds: [productId, 'invalid', 7, null, {}, [productId]] },
    { productIds: Array(100).fill(productId) },
  ])(
    'accepts merge boundaries and leaves invalid ID filtering to the service: %j',
    async (body) => {
      await request(app.getHttpServer())
        .post('/wishlist/merge')
        .set('Authorization', `Bearer ${tokens[0]}`)
        .send(body)
        .expect(200, { added: 0 });
      expect(services.merge).toHaveBeenCalledExactlyOnceWith(userIds[0], body);
    },
  );

  it.each([
    {},
    { productIds: null },
    { productIds: 'bad' },
    { productIds: {} },
    { productIds: Array(101).fill(productId) },
    { productIds: [], userId: userIds[1] },
  ])('rejects an invalid merge body: %j', async (body) => {
    await request(app.getHttpServer())
      .post('/wishlist/merge')
      .set('Authorization', `Bearer ${tokens[0]}`)
      .send(body)
      .expect(400);
    expect(services.merge).not.toHaveBeenCalled();
  });
});
