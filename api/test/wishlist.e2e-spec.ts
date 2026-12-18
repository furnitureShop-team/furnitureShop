import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Prisma, PrismaClient } from '@prisma/client';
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
import { PrismaService } from '../src/prisma/prisma.service.js';
import { WishlistModule } from '../src/wishlist/wishlist.module.js';

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('Wishlist API in PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokens: string[];
  let refreshToken: string;
  let expiredToken: string;
  let missingUserToken: string;
  const tag = `wishlist-${randomUUID()}`;
  const users = [randomUUID(), randomUUID()];
  const categoryId = randomUUID();
  const products = Array.from({ length: 4 }, () => randomUUID());
  const unknownId = randomUUID();

  const get = (user = 0, query: Record<string, unknown> = {}) =>
    request(app.getHttpServer())
      .get('/wishlist')
      .set('Authorization', `Bearer ${tokens[user]}`)
      .query(query);
  const put = (id: string, user = 0) =>
    request(app.getHttpServer())
      .put(`/wishlist/${id}`)
      .set('Authorization', `Bearer ${tokens[user]}`);
  const remove = (id: string, user = 0) =>
    request(app.getHttpServer())
      .delete(`/wishlist/${id}`)
      .set('Authorization', `Bearer ${tokens[user]}`);
  const merge = (body: Parameters<request.Test['send']>[0], user = 0) =>
    request(app.getHttpServer())
      .post('/wishlist/merge')
      .set('Authorization', `Bearer ${tokens[user]}`)
      .send(body);
  type Item = { id: string; name: string; category: { name: string } };

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [WishlistModule],
    }).compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    await prisma.user.createMany({
      data: users.map((id, index) => ({
        id,
        email: `${tag}-${index}@example.test`,
        username: `${tag}-${index}`,
        password: 'unused-test-hash',
      })),
    });
    await prisma.category.create({
      data: {
        id: categoryId,
        slug: tag,
        name: 'Мебель',
        nameKy: 'Эмерек',
        nameEn: 'Furniture',
      },
    });
    await prisma.product.createMany({
      data: products.map((id, index) => ({
        id,
        categoryId,
        slug: `${tag}-${index}`,
        name: `Товар ${index}`,
        nameEn: index === 0 ? 'Sofa' : null,
        nameKy: index === 0 ? 'Диван KY' : null,
        description: 'Описание',
        descriptionEn: index === 0 ? 'Description' : null,
        price: '100.00',
        wholesalePrice: '50.00',
        stock: 0,
        isActive: index !== 2,
      })),
    });
    await prisma.productImage.create({
      data: {
        productId: products[0],
        url: '/static/demo/wishlist-test.webp',
        isMain: true,
      },
    });
    const jwt = app.get(JwtService);
    tokens = await Promise.all(
      users.map((sub) => jwt.signAsync({ sub, tokenUse: 'access' })),
    );
    refreshToken = await jwt.signAsync({ sub: users[0], tokenUse: 'refresh' });
    expiredToken = await jwt.signAsync(
      { sub: users[0], tokenUse: 'access' },
      { expiresIn: -1 },
    );
    missingUserToken = await jwt.signAsync({
      sub: randomUUID(),
      tokenUse: 'access',
    });
  });

  beforeEach(async () => {
    await prisma.wishlist.deleteMany({ where: { userId: { in: users } } });
    await prisma.product.updateMany({
      where: { id: { in: products } },
      data: { isActive: true },
    });
    await prisma.product.update({
      where: { id: products[2] },
      data: { isActive: false },
    });
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.wishlist.deleteMany({ where: { userId: { in: users } } });
        await prisma.product.deleteMany({ where: { id: { in: products } } });
        await prisma.category.deleteMany({ where: { id: categoryId } });
        await prisma.user.deleteMany({ where: { id: { in: users } } });
      }
    } finally {
      await app?.close();
    }
  });

  it.each(['get', 'put', 'delete', 'merge'] as const)(
    'requires a valid access JWT for %s',
    async (method) => {
      const call = () => {
        const server = request(app.getHttpServer());
        if (method === 'get') return server.get('/wishlist');
        if (method === 'put') return server.put(`/wishlist/${products[0]}`);
        if (method === 'delete')
          return server.delete(`/wishlist/${products[0]}`);
        return server.post('/wishlist/merge').send({ productIds: [] });
      };
      await call().expect(401);
      for (const token of [
        'invalid',
        refreshToken,
        expiredToken,
        missingUserToken,
      ]) {
        await call().set('Authorization', `Bearer ${token}`).expect(401);
      }
      expect(
        await prisma.wishlist.count({ where: { userId: { in: users } } }),
      ).toBe(0);
    },
  );

  it('returns default pagination for an empty wishlist', async () => {
    expect((await get().expect(200)).body).toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });
  });

  it('filters inactive and foreign items before pagination and counting', async () => {
    const createdAt = new Date('2026-01-01T00:00:00Z');
    // Fixed wishlist IDs make the tie-breaker independently verifiable.
    const wishlistIds = [randomUUID(), randomUUID()].sort();
    await prisma.wishlist.createMany({
      data: [
        {
          id: wishlistIds[0],
          userId: users[0],
          productId: products[0],
          createdAt,
        },
        {
          id: wishlistIds[1],
          userId: users[0],
          productId: products[1],
          createdAt,
        },
        {
          userId: users[0],
          productId: products[2],
          createdAt: new Date('2026-01-02T00:00:00Z'),
        },
        { userId: users[1], productId: products[3], createdAt },
      ],
    });
    const first = (await get(0, { page: 1, limit: 1 }).expect(200)).body;
    const second = (await get(0, { page: 2, limit: 1 }).expect(200)).body;
    expect(first).toMatchObject({ total: 2, page: 1, limit: 1, totalPages: 2 });
    expect(second).toMatchObject({
      total: 2,
      page: 2,
      limit: 1,
      totalPages: 2,
    });
    expect([first.data[0].id, second.data[0].id]).toEqual(products.slice(0, 2));
    expect(
      (await get(0, { page: 3, limit: 1 }).expect(200)).body,
    ).toMatchObject({ data: [], total: 2, totalPages: 2 });
    expect(
      (await get(1).expect(200)).body.data.map((item: Item) => item.id),
    ).toEqual([products[3]]);
  });

  it.each([
    ['ru', 'Товар 0', 'Описание', 'Мебель'],
    ['ky', 'Диван KY', 'Описание', 'Эмерек'],
    ['en', 'Sofa', 'Description', 'Furniture'],
  ])(
    'returns localized public products for %s with Russian fallback',
    async (locale, name, description, categoryName) => {
      await put(products[0]).expect(200);
      await put(products[1]).expect(200);
      const items = (await get(0, { locale }).expect(200)).body.data as Item[];
      expect(items.find((item) => item.id === products[0])).toMatchObject({
        name,
        description,
        category: { name: categoryName },
        images: [
          expect.objectContaining({ url: '/static/demo/wishlist-test.webp' }),
        ],
      });
      expect(items.find((item) => item.id === products[1])?.name).toBe(
        'Товар 1',
      );
      for (const item of items) {
        for (const field of [
          'wholesalePrice',
          'nameKy',
          'nameEn',
          'descriptionKy',
          'descriptionEn',
        ])
          expect(item).not.toHaveProperty(field);
        expect(item.category).not.toHaveProperty('nameKy');
        expect(item.category).not.toHaveProperty('nameEn');
      }
    },
  );

  it('keeps one record and its original timestamp on concurrent and repeated PUT', async () => {
    await Promise.all([
      put(products[0]).expect(200),
      put(products[0]).expect(200),
    ]);
    const where = { userId: users[0], productId: products[0] };
    const original = await prisma.wishlist.findFirstOrThrow({ where });
    await put(products[0]).expect(200);
    expect(await prisma.wishlist.findMany({ where })).toEqual([original]);
  });

  it.each([2, -1])(
    'rejects an inactive or missing product: %s',
    async (index) => {
      await put(index === -1 ? unknownId : products[index]).expect(404);
      expect((await get().expect(200)).body.total).toBe(0);
    },
  );

  it('hides a subsequently deactivated product but still allows removing it', async () => {
    await put(products[0]).expect(200);
    await prisma.product.update({
      where: { id: products[0] },
      data: { isActive: false },
    });
    expect((await get().expect(200)).body).toMatchObject({
      data: [],
      total: 0,
    });
    await put(products[0]).expect(404);
    await remove(products[0]).expect(200, { success: true });
  });

  it('scopes idempotent DELETE to the signed-in user', async () => {
    await put(products[0], 0).expect(200);
    await put(products[0], 1).expect(200);
    await remove(products[0], 0).expect(200, { success: true });
    await remove(products[0], 0).expect(200, { success: true });
    await remove(unknownId, 0).expect(200, { success: true });
    expect((await get(0).expect(200)).body.total).toBe(0);
    expect((await get(1).expect(200)).body.total).toBe(1);
  });

  it('merges into the current user only, preserving existing items and ignoring bad IDs', async () => {
    await put(products[3]).expect(200);
    await put(products[0], 1).expect(200);
    const body = {
      productIds: [
        products[0],
        products[0].toUpperCase(),
        products[1],
        products[2],
        unknownId,
        'invalid',
        42,
        null,
        {},
        [products[0]],
      ],
    };
    await merge(body).expect(200, { added: 2 });
    await merge(body).expect(200, { added: 0 });
    expect(
      (await get().expect(200)).body.data.map((item: Item) => item.id).sort(),
    ).toEqual([products[0], products[1], products[3]].sort());
    expect((await get(1).expect(200)).body.total).toBe(1);
  });

  it('deduplicates concurrent overlapping merges', async () => {
    const results = await Promise.all([
      merge({ productIds: products.slice(0, 2) }).expect(200),
      merge({ productIds: [products[1], products[0]] }).expect(200),
    ]);
    expect(results.reduce((sum, result) => sum + result.body.added, 0)).toBe(2);
    expect((await get().expect(200)).body.total).toBe(2);
  });

  it('rejects a deletion before a pending merge deadline and an expired merge after deletion', async () => {
    const ids = [products[0]];
    await merge({ productIds: ids, deadline: Date.now() + 10_000 }).expect(
      200,
      { added: 1 },
    );
    await remove(products[0])
      .query({ mergeDeadline: Date.now() + 10_000 })
      .expect(409);
    expect((await get().expect(200)).body.total).toBe(1);
    const expired = Date.now() - 1_000;
    await remove(products[0]).query({ mergeDeadline: expired }).expect(200);
    await merge({ productIds: ids, deadline: expired }).expect(409);
    expect((await get().expect(200)).body.total).toBe(0);
  });

  it('rejects an explicit null deadline for empty and nonempty batches', async () => {
    for (const productIds of [[], [products[0]]]) {
      const response = await merge({ productIds, deadline: null }).expect(400);
      expect(response.body.message).toEqual(
        expect.arrayContaining(['deadline must be an integer number']),
      );
    }
    expect((await get().expect(200)).body.total).toBe(0);
    await merge({ productIds: [] }).expect(200, { added: 0 });
    await merge({ productIds: [products[0]] }).expect(200, { added: 1 });
  });

  it('accepts empty and all-invalid merges, and exactly 100 raw elements', async () => {
    await merge({ productIds: [] }).expect(200, { added: 0 });
    await merge({ productIds: ['bad', unknownId, products[2], null] }).expect(
      200,
      { added: 0 },
    );
    await merge({ productIds: Array(100).fill(products[0]) }).expect(200, {
      added: 1,
    });
  });

  it.each([
    {},
    { productIds: null },
    { productIds: 'invalid' },
    { productIds: {} },
    { productIds: Array(101).fill(products[0]) },
    { productIds: [], userId: users[1] },
  ])('rejects invalid merge input without side effects: %j', async (body) => {
    await merge(body).expect(400);
    expect((await get().expect(200)).body.total).toBe(0);
  });

  it.each([
    { page: 0 },
    { page: -1 },
    { page: 1.5 },
    { page: 'invalid' },
    { page: ['1', '2'] },
    { limit: 0 },
    { limit: 101 },
    { limit: 'invalid' },
    { locale: 'de' },
    { userId: users[1] },
    { page: 2_147_483_647, limit: 100 },
  ])('rejects invalid list query: %j', async (query) => {
    await get(0, query).expect(400);
  });

  it('rejects malformed path UUIDs', async () => {
    await put('not-a-uuid').expect(400);
    await remove('not-a-uuid').expect(400);
  });

  it.each(['delete', 'deactivate'] as const)(
    'holds product eligibility locks through HTTP insertion against concurrent %s',
    async (operation) => {
      const selected = randomUUID();
      await prisma.product.create({
        data: {
          id: selected,
          categoryId,
          slug: `${tag}-${selected}`,
          name: 'Race fixture',
          price: '100',
        },
      });
      const reached = deferred<void>();
      const release = deferred<void>();
      const original = prisma.$transaction.bind(prisma);
      const spy = vi.spyOn(prisma, '$transaction').mockImplementation((async (
        work: (tx: Prisma.TransactionClient) => Promise<unknown>,
      ) =>
        original(
          async (tx) =>
            work(
              new Proxy(tx, {
                get(target, key) {
                  if (key !== 'wishlist') return Reflect.get(target, key);
                  return new Proxy(target.wishlist, {
                    get(delegate, method) {
                      if (method !== 'createMany')
                        return Reflect.get(delegate, method);
                      return async (args: Prisma.WishlistCreateManyArgs) => {
                        reached.resolve();
                        await release.promise;
                        return delegate.createMany(args);
                      };
                    },
                  });
                },
              }),
            ),
          { timeout: 15_000 },
        )) as typeof prisma.$transaction);
      const other = new PrismaClient();
      let write: Promise<unknown> | undefined;
      let http: Promise<request.Response> | undefined;
      try {
        http = (
          operation === 'delete'
            ? merge({ productIds: [selected, products[0]] })
            : put(selected)
        ).then((response) => response);
        await Promise.race([
          reached.promise,
          http.then(() => {
            throw new Error('Insertion gate not reached');
          }),
        ]);
        spy.mockRestore();
        const pidReady = deferred<number>();
        write = other.$transaction(
          async (tx) => {
            const [row] = await tx.$queryRaw<
              { pid: number }[]
            >`SELECT pg_backend_pid() AS pid`;
            pidReady.resolve(row.pid);
            if (operation === 'delete')
              await tx.product.delete({ where: { id: selected } });
            else
              await tx.product.update({
                where: { id: selected },
                data: { isActive: false },
              });
          },
          { timeout: 15_000 },
        );
        // Observe a real PostgreSQL lock wait instead of assuming scheduling
        // from an arbitrary sleep. The third connection cannot affect fixtures.
        const pid = await pidReady.promise;
        const deadline = Date.now() + 5_000;
        let blocked = false;
        while (Date.now() < deadline) {
          const [state] = await prisma.$queryRaw<{ blocked: boolean }[]>`
            SELECT cardinality(pg_blocking_pids(${pid}::int)) > 0 AS blocked
          `;
          if (state.blocked) {
            blocked = true;
            break;
          }
          await delay(10);
        }
        expect(blocked).toBe(true);
        release.resolve();
        const response = await http;
        expect(response.status).toBe(200);
        if (operation === 'delete') expect(response.body).toEqual({ added: 2 });
        await write;
        // The concurrent change happens after insertion commits. Deleting one
        // product must not roll back the other valid merge entry.
        if (operation === 'delete') {
          expect(
            await prisma.wishlist.count({
              where: { userId: users[0], productId: products[0] },
            }),
          ).toBe(1);
        } else {
          expect(
            await prisma.wishlist.count({
              where: { userId: users[0], productId: selected },
            }),
          ).toBe(1);
        }
      } finally {
        spy.mockRestore();
        release.resolve();
        await Promise.allSettled([http, write]);
        await other.$disconnect();
        await prisma.product.deleteMany({ where: { id: selected } });
      }
    },
    20_000,
  );
});
