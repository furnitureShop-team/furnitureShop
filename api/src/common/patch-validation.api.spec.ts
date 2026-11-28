import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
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
import { BannersController } from '../banners/banners.controller.js';
import { BannersService } from '../banners/banners.service.js';
import { CategoriesController } from '../categories/categories.controller.js';
import { CategoriesService } from '../categories/categories.service.js';
import { configureApp } from '../configure-app.js';
import { ProductsController } from '../products/products.controller.js';
import { ProductsService } from '../products/products.service.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { RolesGuard } from './guards/roles.guard.js';

describe('Validation on product, category and banner write routes', () => {
  let app: INestApplication;
  const id = 'existing-record';
  const services = {
    products: {
      update: vi.fn().mockResolvedValue({ id }),
      create: vi.fn().mockResolvedValue({ id }),
    },
    categories: {
      update: vi.fn().mockResolvedValue({ id }),
      create: vi.fn().mockResolvedValue({ id }),
    },
    banners: {
      update: vi.fn().mockResolvedValue({ id }),
      create: vi.fn().mockResolvedValue({ id }),
    },
  };

  beforeAll(async () => {
    const bypassAuthorization = { canActivate: () => true };
    const module = await Test.createTestingModule({
      controllers: [
        ProductsController,
        CategoriesController,
        BannersController,
      ],
      providers: [
        { provide: ProductsService, useValue: services.products },
        { provide: CategoriesService, useValue: services.categories },
        { provide: BannersService, useValue: services.banners },
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: vi.fn().mockReturnValue('http://localhost:3001'),
          },
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(bypassAuthorization)
      .overrideGuard(RolesGuard)
      .useValue(bypassAuthorization)
      .compile();

    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it.each([
    ['products', 'isNew', null],
    ['products', 'isHit', null],
    ['products', 'isSale', null],
    ['banners', 'image', null],
    ['banners', 'isActive', null],
    ['banners', 'sortOrder', null],
    ['banners', 'sortOrder', 2_147_483_648],
    ['categories', 'segment', null],
  ] as const)(
    'rejects invalid %s field %s (%j) before calling the service',
    async (resource, field, value) => {
      const path = `/${resource}/${id}`;
      const response = await request(app.getHttpServer())
        .patch(path)
        .send({ [field]: value })
        .expect(400);

      expect(response.body).toMatchObject({
        statusCode: 400,
        path,
        message: expect.arrayContaining([expect.stringContaining(field)]),
      });
      expect(services[resource].update).not.toHaveBeenCalled();
    },
  );

  it.each([
    { resource: 'products', payload: {} },
    { resource: 'categories', payload: {} },
    { resource: 'banners', payload: {} },
    {
      resource: 'products',
      payload: {
        description: null,
        oldPrice: null,
        wholesalePrice: null,
        isNew: false,
        isHit: false,
        isSale: false,
        stock: 0,
      },
    },
    { resource: 'categories', payload: { image: null, parentId: null } },
    {
      resource: 'banners',
      payload: {
        alt: null,
        link: null,
        startsAt: null,
        endsAt: null,
        isActive: false,
        sortOrder: 0,
      },
    },
    { resource: 'banners', payload: { sortOrder: 2_147_483_647 } },
  ] as const)(
    'passes the allowed PATCH payload for $resource ($payload)',
    async ({ resource, payload }) => {
      await request(app.getHttpServer())
        .patch(`/${resource}/${id}`)
        .send(payload)
        .expect(200);

      const update = services[resource].update;
      expect(update).toHaveBeenCalledOnce();
      expect(update.mock.calls[0].slice(0, 2)).toEqual([id, payload]);
    },
  );

  it('converts multipart banner flags and sort order and clears nullable fields', async () => {
    await request(app.getHttpServer())
      .patch(`/banners/${id}`)
      .field({
        isActive: 'false',
        sortOrder: '0',
        alt: 'null',
        link: 'null',
        startsAt: 'null',
        endsAt: 'null',
      })
      .expect(200);

    expect(services.banners.update).toHaveBeenCalledExactlyOnceWith(
      id,
      {
        isActive: false,
        sortOrder: 0,
        alt: null,
        link: null,
        startsAt: null,
        endsAt: null,
      },
      undefined,
      expect.any(String),
    );
  });

  it.each([
    { resource: 'categories', payload: { name: 'Chairs', slug: 'chairs' } },
    {
      resource: 'products',
      payload: { name: 'Chair', slug: 'chair', price: 100, categoryId: id },
    },
    {
      resource: 'banners',
      payload: {
        title: 'New arrivals',
        image: 'https://example.com/banner.webp',
      },
    },
  ] as const)(
    'accepts POST /$resource with defaulted fields omitted',
    async ({ resource, payload }) => {
      await request(app.getHttpServer())
        .post(`/${resource}`)
        .send(payload)
        .expect(201);

      const create = services[resource].create;
      expect(create).toHaveBeenCalledOnce();
      expect(create.mock.calls[0][0]).toEqual(payload);
    },
  );
});
