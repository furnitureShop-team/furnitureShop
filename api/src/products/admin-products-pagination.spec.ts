import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma, Role } from '@prisma/client';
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
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../common/guards/roles.guard.js';
import { configureApp } from '../configure-app.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { adminProductSelect } from './admin-product.select.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { ConfigService } from '@nestjs/config';

const adminList = '/products/admin/list';
const initialProducts = [
  { id: 'c', isActive: true, wholesalePrice: '30.00' },
  { id: 'b', isActive: false, wholesalePrice: '20.00' },
  { id: 'a', isActive: true, wholesalePrice: '10.00' },
];

type ProductFilter = { isActive?: boolean };

const toPublicRow = ({ id, isActive }: { id: string; isActive: boolean }) => ({
  id,
  isActive,
  name: `Product ${id}`,
  nameKy: null,
  nameEn: null,
  description: null,
  descriptionKy: null,
  descriptionEn: null,
  category: { id: 'category-1', name: 'Category', nameKy: null, nameEn: null },
});

describe('Admin product pagination HTTP API', () => {
  let app: INestApplication;
  let jwt: JwtService;
  let products: typeof initialProducts;

  const matching = (where?: ProductFilter) =>
    products.filter(
      (item) =>
        where?.isActive === undefined || item.isActive === where.isActive,
    );

  const product = {
    count: vi.fn(
      async ({ where }: { where?: ProductFilter }) => matching(where).length,
    ),
    findMany: vi.fn(
      async ({
        where,
        skip = 0,
        take,
        select,
      }: {
        where?: ProductFilter;
        skip?: number;
        take?: number;
        select?: { wholesalePrice?: boolean };
      }) => {
        const rows = matching(where).sort((a, b) => a.id.localeCompare(b.id));
        const page = rows.slice(
          skip,
          take === undefined ? undefined : skip + take,
        );

        return select && !select.wholesalePrice ? page.map(toPublicRow) : page;
      },
    ),
    findUnique: vi.fn(
      async ({
        where,
        select,
      }: {
        where: { id: string };
        select?: { wholesalePrice?: boolean };
      }) => {
        const item = products.find((candidate) => candidate.id === where.id);

        if (!item) return null;

        return select && !select.wholesalePrice ? toPublicRow(item) : item;
      },
    ),
    findFirst: vi.fn(
      async ({
        where,
        select,
      }: {
        where: {
          isActive?: boolean;
          OR?: Array<{ id?: string; slug?: string }>;
        };
        select?: { wholesalePrice?: boolean };
      }) => {
        const item = products.find(
          (candidate) =>
            (where.isActive === undefined ||
              candidate.isActive === where.isActive) &&
            where.OR?.some((match) => match.id === candidate.id),
        );

        if (!item) return null;

        return select && !select.wholesalePrice ? toPublicRow(item) : item;
      },
    ),
    update: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { isActive: boolean };
      }) => {
        const item = products.find((row) => row.id === where.id);
        if (!item) throw new Error('Missing test product');

        item.isActive = data.isActive;
        return item;
      },
    ),
  };

  const tx = {
    product,
    category: {
      findUnique: vi.fn(),
    },
  };
  const prisma = {
    product,
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        role: where.id === 'admin' ? Role.ADMIN : Role.USER,
        authVersion: 0,
      })),
    },
    $transaction: vi.fn(
      (
        operation:
          Promise<unknown>[] | ((client: typeof tx) => Promise<unknown>),
        _options?: {
          isolationLevel: Prisma.TransactionIsolationLevel;
        },
      ) => {
        void _options;

        if (typeof operation === 'function') {
          return operation(tx);
        }

        return Promise.all(operation);
      },
    ),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          secret: 'task-103-test-only-secret',
          signOptions: { expiresIn: '5m' },
        }),
      ],
      controllers: [ProductsController],
      providers: [
        ProductsService,
        JwtAuthGuard,
        RolesGuard,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: vi.fn().mockReturnValue('http://localhost:3001'),
          },
        },
      ],
    }).compile();

    jwt = module.get(JwtService);
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    products = initialProducts.map((item) => ({ ...item }));
  });

  afterAll(async () => {
    await app?.close();
  });

  const token = (sub: string) => jwt.sign({ sub, tokenUse: 'access' });

  const getAdminList = (query = '') =>
    request(app.getHttpServer())
      .get(`${adminList}${query}`)
      .set('Authorization', `Bearer ${token('admin')}`);

  const getAdminProduct = (id: string) =>
    request(app.getHttpServer())
      .get(`/products/admin/${id}`)
      .set('Authorization', `Bearer ${token('admin')}`);

  it('returns 401 without a token and 403 for a regular user', async () => {
    await request(app.getHttpServer()).get(adminList).expect(401);
    await request(app.getHttpServer())
      .get(adminList)
      .set('Authorization', `Bearer ${token('user')}`)
      .expect(403);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('protects product detail reads and returns inactive products with wholesale price', async () => {
    await request(app.getHttpServer()).get('/products/admin/b').expect(401);
    await request(app.getHttpServer())
      .get('/products/admin/b')
      .set('Authorization', `Bearer ${token('user')}`)
      .expect(403);
    expect(product.findUnique).not.toHaveBeenCalled();

    const response = await getAdminProduct('b').expect(200);

    expect(response.body).toEqual({
      id: 'b',
      isActive: false,
      wholesalePrice: '20.00',
    });
    expect(product.findUnique).toHaveBeenCalledWith({
      where: { id: 'b' },
      select: adminProductSelect,
    });
  });

  it.each(['?page=0', '?page=1.5', '?limit=101', '?limit=0', '?status=wrong'])(
    'rejects invalid query %s',
    async (query) => {
      await getAdminList(query).expect(400);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it('returns a protected second page and applies the same filter to count and data', async () => {
    const response = await getAdminList('?page=2&limit=1&status=active').expect(
      200,
    );

    expect(response.body).toEqual({
      data: [{ id: 'c', isActive: true, wholesalePrice: '30.00' }],
      total: 2,
      page: 2,
      limit: 1,
      totalPages: 2,
    });
    expect(product.count).toHaveBeenCalledWith({ where: { isActive: true } });
    expect(product.findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      skip: 1,
      take: 1,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: adminProductSelect,
    });
    const [batchQueries, transactionOptions] =
      prisma.$transaction.mock.calls[0];

    expect(batchQueries).toHaveLength(2);
    expect(transactionOptions).toEqual({
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  });

  it('returns only inactive products for the inactive filter', async () => {
    const response = await getAdminList('?status=inactive').expect(200);
    expect(response.body).toMatchObject({
      data: [{ id: 'b', isActive: false, wholesalePrice: '20.00' }],
      total: 1,
      totalPages: 1,
    });
  });

  it('returns an empty result when no products match the status filter', async () => {
    products = products.map((item) => ({ ...item, isActive: true }));

    const response = await getAdminList('?status=inactive').expect(200);

    expect(response.body).toEqual({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });
    expect(product.count).toHaveBeenCalledWith({
      where: { isActive: false },
    });
    expect(product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: false },
      }),
    );
  });

  it('includes inactive items by default and keeps wholesale prices out of public responses', async () => {
    const admin = await getAdminList().expect(200);
    expect(admin.body).toMatchObject({
      total: 3,
      page: 1,
      limit: 25,
      totalPages: 1,
    });
    expect(admin.body.data).toContainEqual({
      id: 'b',
      isActive: false,
      wholesalePrice: '20.00',
    });

    const publicPage = await request(app.getHttpServer())
      .get('/products')
      .expect(200);
    expect(publicPage.body.data.map((item: { id: string }) => item.id)).toEqual(
      ['a', 'c'],
    );

    for (const item of publicPage.body.data) {
      expect(item).toMatchObject({
        isActive: true,
        category: { name: 'Category' },
      });
      expect(item).not.toHaveProperty('wholesalePrice');
      expect(item).not.toHaveProperty('nameKy');
    }

    const publicDetail = await request(app.getHttpServer())
      .get('/products/a')
      .expect(200);
    expect(publicDetail.body).toMatchObject({
      id: 'a',
      isActive: true,
      name: 'Product a',
    });
    expect(publicDetail.body).not.toHaveProperty('wholesalePrice');
  });

  it('reports the last valid page after deactivating its final matching item', async () => {
    await request(app.getHttpServer())
      .delete('/products/c')
      .set('Authorization', `Bearer ${token('admin')}`)
      .expect(204);

    const empty = await getAdminList('?page=2&limit=1&status=active').expect(
      200,
    );
    expect(empty.body).toEqual({
      data: [],
      total: 1,
      page: 2,
      limit: 1,
      totalPages: 1,
    });

    const previous = await getAdminList('?page=1&limit=1&status=active').expect(
      200,
    );
    expect(previous.body.data).toEqual([
      { id: 'a', isActive: true, wholesalePrice: '10.00' },
    ]);
  });

  it('returns an empty page for a very large page number', async () => {
    const response = await getAdminList('?page=2147483647&limit=100').expect(
      200,
    );

    expect(response.body).toEqual({
      data: [],
      total: 3,
      page: 2147483647,
      limit: 100,
      totalPages: 1,
    });
    expect(product.count).toHaveBeenCalledWith({ where: {} });
    expect(product.findMany).not.toHaveBeenCalled();
  });
});
