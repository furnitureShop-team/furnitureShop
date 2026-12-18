import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ProductsModule } from '../src/products/products.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { configureApp } from '../src/configure-app.js';

describe('Public product search in PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mainId: string;
  let fallbackId: string;
  let symbolId: string;
  let parentId: string;
  let childId: string;
  let outsideId: string;

  const token = randomUUID();
  const parentSlug = `search-parent-${token}`;
  const productIds: string[] = [];
  const categoryIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [ProductsModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    const parent = await prisma.category.create({
      data: { name: 'Search parent', slug: parentSlug },
    });
    parentId = parent.id;
    categoryIds.push(parent.id);

    const child = await prisma.category.create({
      data: {
        name: 'Search child',
        slug: `search-child-${token}`,
        parentId,
      },
    });
    childId = child.id;
    categoryIds.push(child.id);

    const outside = await prisma.category.create({
      data: { name: 'Outside category', slug: `search-outside-${token}` },
    });
    outsideId = outside.id;
    categoryIds.push(outside.id);

    const fixtures = [
      {
        name: `Диван ${token}`,
        nameKy: `Өрүк ${token}`,
        nameEn: `Sofa ${token}`,
        description: `description-only-${token}`,
        slug: `slug-${token}`,
        categoryId: childId,
        isSale: true,
        isNew: true,
        isHit: true,
      },
      {
        name: `Other ${token}`,
        slug: `fallback-${token}`,
        categoryId: childId,
      },
      {
        name: `Symbols %_ \\x ${token}`,
        slug: `symbols-${token}`,
        categoryId: parentId,
      },
      {
        // This decoy catches either % or _ accidentally acting as a wildcard.
        name: `Symbols %Q A_ x ${token}`,
        slug: `decoy-${token}`,
        categoryId: parentId,
      },
      {
        name: `Диван ${token}`,
        slug: `inactive-${token}`,
        categoryId: childId,
        isActive: false,
      },
      {
        name: `Диван ${token}`,
        slug: `outside-${token}`,
        categoryId: outsideId,
      },
    ];

    for (const [index, fixture] of fixtures.entries()) {
      const product = await prisma.product.create({
        data: {
          price: '100.00',
          wholesalePrice: '50.00',
          createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)),
          ...fixture,
        },
      });
      productIds.push(product.id);
    }

    [mainId, fallbackId, symbolId] = productIds;
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.product.deleteMany({ where: { id: { in: productIds } } });
        await prisma.category.deleteMany({
          where: { id: { in: categoryIds } },
        });
      }
    } finally {
      await app?.close();
    }
  });

  const get = (query: Record<string, string | number> = {}) =>
    request(app.getHttpServer())
      .get('/products')
      .query({ categorySlug: parentSlug, ...query });

  type Item = { id: string; name: string };
  const ids = (data: Item[]) => data.map((item) => item.id);

  it.each([
    ['ru', 'дИвАн', 'Диван'],
    ['ky', 'өРүК', 'Өрүк'],
    ['en', 'sOfA', 'Sofa'],
  ] as const)(
    'matches a name and localizes to %s',
    async (locale, term, name) => {
      const response = await get({
        search: `  ${term} ${token}  `,
        locale,
      }).expect(200);
      expect(response.body).toMatchObject({
        total: 1,
        page: 1,
        limit: 25,
        totalPages: 1,
      });
      expect(ids(response.body.data)).toEqual([mainId]);
      expect(response.body.data[0].name).toBe(`${name} ${token}`);
      expect(response.body.data[0]).not.toHaveProperty('wholesalePrice');
      expect(response.body.data[0]).not.toHaveProperty('nameKy');
      expect(response.body.data[0]).not.toHaveProperty('nameEn');
    },
  );

  it('searches translations independently of response locale', async () => {
    const response = await get({
      search: `Sofa ${token}`,
      locale: 'ru',
    }).expect(200);
    expect(ids(response.body.data)).toEqual([mainId]);
    expect(response.body.data[0].name).toBe(`Диван ${token}`);
  });

  it('matches a slug substring case-insensitively', async () => {
    const response = await get({ search: `LUG-${token.toUpperCase()}` }).expect(
      200,
    );
    expect(response.body.total).toBe(1);
    expect(ids(response.body.data)).toEqual([mainId]);
  });

  it('keeps Russian fallback when a translation is missing', async () => {
    const response = await get({
      search: `Other ${token}`,
      locale: 'en',
    }).expect(200);
    expect(response.body.total).toBe(1);
    expect(response.body.data[0]).toMatchObject({
      id: fallbackId,
      name: `Other ${token}`,
    });
  });

  it.each(['%_', '\\x'])('treats %s as literal content', async (search) => {
    const response = await get({ search }).expect(200);
    expect(response.body.total).toBe(1);
    expect(ids(response.body.data)).toEqual([symbolId]);
  });

  it('combines search, parent category and all true flags', async () => {
    const response = await get({
      search: token,
      sale: 'true',
      new: 'true',
      hit: 'true',
    }).expect(200);
    expect(response.body.total).toBe(1);
    expect(ids(response.body.data)).toEqual([mainId]);
  });

  it('combines search with false flags', async () => {
    const response = await get({
      search: token,
      sale: 'false',
      new: 'false',
      hit: 'false',
    }).expect(200);
    expect(response.body.total).toBe(3);
    expect(ids(response.body.data).sort()).toEqual(
      [fallbackId, symbolId, productIds[3]].sort(),
    );
  });

  it.each(['sale', 'new', 'hit'])(
    'applies the %s filter independently',
    async (flag) => {
      const response = await get({ search: token, [flag]: 'true' }).expect(200);
      expect(ids(response.body.data)).toEqual([mainId]);
      expect(response.body.total).toBe(1);
    },
  );

  it('supports categoryId with search', async () => {
    const response = await request(app.getHttpServer())
      .get('/products')
      .query({ categoryId: childId, search: token })
      .expect(200);
    expect(response.body.total).toBe(2);
    expect(ids(response.body.data).sort()).toEqual([mainId, fallbackId].sort());
  });

  it('preserves categorySlug precedence over categoryId', async () => {
    const response = await get({
      categoryId: outsideId,
      search: `Диван ${token}`,
    }).expect(200);
    expect(ids(response.body.data)).toEqual([mainId]);
  });

  it('excludes inactive matches even without a category filter', async () => {
    const response = await request(app.getHttpServer())
      .get('/products')
      .query({ search: `Диван ${token}` })
      .expect(200);
    expect(response.body.total).toBe(2);
    expect(ids(response.body.data).sort()).toEqual(
      [mainId, productIds[5]].sort(),
    );
  });

  it('paginates the matching set with a stable order', async () => {
    const first = await get({ search: token, page: 1, limit: 2 }).expect(200);
    const second = await get({ search: token, page: 2, limit: 2 }).expect(200);
    expect(first.body).toMatchObject({
      total: 4,
      page: 1,
      limit: 2,
      totalPages: 2,
    });
    expect(second.body).toMatchObject({
      total: 4,
      page: 2,
      limit: 2,
      totalPages: 2,
    });
    expect(ids([...first.body.data, ...second.body.data])).toEqual([
      productIds[3],
      symbolId,
      fallbackId,
      mainId,
    ]);
  });

  it('returns an empty page after the last matching page', async () => {
    const response = await get({ search: token, page: 3, limit: 2 }).expect(
      200,
    );
    expect(response.body).toMatchObject({
      data: [],
      total: 4,
      page: 3,
      limit: 2,
      totalPages: 2,
    });
  });

  it.each([`missing-${token}`, `description-only-${token}`])(
    'returns no matches for %s',
    async (search) => {
      const response = await get({ search }).expect(200);
      expect(response.body).toMatchObject({
        data: [],
        total: 0,
        totalPages: 0,
      });
    },
  );

  it('preserves listing without search', async () => {
    const response = await get().expect(200);
    expect(response.body.total).toBe(4);
    expect(response.body.data).toHaveLength(4);
  });

  it.each(['', ' ', 'a', ' a ', 'a'.repeat(101)])(
    'returns 400 for invalid search: %s',
    async (search) => {
      const response = await get({ search }).expect(400);
      expect(response.body.statusCode).toBe(400);
    },
  );

  it.each(['%00sofa', 'so%00fa', 'sofa%00'])(
    'returns 400 for a NUL byte in search: %s',
    async (search) => {
      const response = await request(app.getHttpServer())
        .get(`/products?search=${search}`)
        .expect(400);

      expect(response.body.statusCode).toBe(400);
      expect(response.body.message).toContain(
        'search must not contain a NUL character',
      );
    },
  );

  it('accepts literal percent-encoded text without decoding it twice', async () => {
    await request(app.getHttpServer())
      .get('/products?search=so%2500fa')
      .expect(200);
  });

  it('rejects repeated search parameters', async () => {
    await request(app.getHttpServer())
      .get('/products?search=chair&search=table')
      .expect(400);
  });

  it.each(['ab', 'a'.repeat(100), `  ${'a'.repeat(100)}  `])(
    'accepts the search length boundary',
    async (search) => {
      await get({ search }).expect(200);
    },
  );
});
