import { Controller, Get, Post, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Throttle, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { ProductsController } from '../../products/products.controller.js';
import { ProductsService } from '../../products/products.service.js';
import { CategoriesController } from '../../categories/categories.controller.js';
import { CategoriesService } from '../../categories/categories.service.js';
import { BannersController } from '../../banners/banners.controller.js';
import { BannersService } from '../../banners/banners.service.js';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { SsrCatalog } from '../decorators/ssr-catalog.decorator.js';
import {
  CatalogThrottlerGuard,
  validateSsrCatalogSecret,
} from './catalog-throttler.guard.js';

const secret = 'test-ssr-catalog-secret-at-least-32-bytes';
const ipA = '203.0.113.10';
const ipB = '203.0.113.11';
const headers = (ip: string) => ({
  'x-ssr-catalog-secret': secret,
  'x-ssr-client-ip': ip,
});

@Controller('other')
class OtherController {
  @Get('catalog')
  @SsrCatalog()
  catalog() {
    return [];
  }
  @Get()
  read() {
    return [];
  }

  @Post('login')
  @Throttle({ default: { limit: 1, ttl: 60_000 } })
  login() {
    return {};
  }
}

describe('SSR catalog quotas over HTTP', () => {
  let app: INestApplication;

  beforeEach(async () => {
    vi.stubEnv('SSR_CATALOG_SECRET', secret);
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ limit: 2, ttl: 60_000 }])],
      controllers: [
        ProductsController,
        CategoriesController,
        BannersController,
        OtherController,
      ],
      providers: [
        { provide: APP_GUARD, useClass: CatalogThrottlerGuard },
        {
          provide: ProductsService,
          useValue: { findAll: () => [], findOne: () => ({ id: 'product' }) },
        },
        { provide: CategoriesService, useValue: { findAll: () => [] } },
        { provide: BannersService, useValue: { findActive: () => [] } },
        { provide: ConfigService, useValue: {} },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => false })
      .compile();
    app = module.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  it.each(['/products', '/products/product', '/categories', '/banners'])(
    '%s gives visitors independent bounded quotas and separates browser traffic',
    async (path) => {
      const get = () => request(app.getHttpServer()).get(path);
      await get().set(headers(ipA)).expect(200);
      await get().set(headers(ipA)).expect(200);
      const limited = await get().set(headers(ipA)).expect(429);
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      await get().set(headers(ipB)).expect(200);
      await get().expect(200);
      await get().expect(200);
      await get().expect(429);
      await get().set(headers(ipB)).expect(200);
      await get().set(headers(ipB)).expect(429);
    },
  );

  it.each([
    { 'x-ssr-client-ip': ipA },
    { 'x-ssr-catalog-secret': 'wrong', 'x-ssr-client-ip': ipA },
    { 'x-ssr-catalog-secret': secret },
    headers('not-an-ip'),
    headers(`${ipA}, ${ipB}`),
    headers('203.0.113.10:3000'),
    { 'x-ssr-catalog-secret': `${secret}, ${secret}`, 'x-ssr-client-ip': ipA },
  ])(
    'untrusted or malformed SSR headers retain the normal limit: %j',
    async (invalid) => {
      const get = () => request(app.getHttpServer()).get('/products');
      await get().expect(200);
      await get().expect(200);
      await get().set(invalid).set('x-forwarded-for', ipB).expect(429);
    },
  );

  it('ignores SSR identity on other routes and preserves auth-specific limits', async () => {
    await request(app.getHttpServer())
      .get('/other')
      .set(headers(ipA))
      .expect(200);
    await request(app.getHttpServer())
      .get('/other')
      .set(headers(ipB))
      .expect(200);
    await request(app.getHttpServer())
      .get('/other')
      .set(headers('203.0.113.12'))
      .expect(429);
    await request(app.getHttpServer())
      .post('/other/login')
      .set(headers(ipA))
      .expect(201);
    await request(app.getHttpServer())
      .post('/other/login')
      .set(headers(ipB))
      .expect(429);
    await request(app.getHttpServer())
      .get('/products/admin/list')
      .set(headers(ipA))
      .expect(403);
  });

  it('normalizes IPv6 subnets and IPv4-mapped addresses using the standard limiter', async () => {
    const get = (ip: string) =>
      request(app.getHttpServer()).get('/products').set(headers(ip));
    await get('2001:db8:1234:5600::1').expect(200);
    await get('2001:0db8:1234:5600:0:0:0:2').expect(200);
    await get('2001:db8:1234:5600::3').expect(429);
    await get('2001:db8:1234:5700::1').expect(200);
    await get(ipA).expect(200);
    await get(`::ffff:${ipA}`).expect(200);
    await get(ipA).expect(429);
  });

  it('disables special handling when the server secret is unset', async () => {
    await app.close();
    vi.stubEnv('SSR_CATALOG_SECRET', '');
    await beforeDisabledApp();
    await request(app.getHttpServer())
      .get('/other/catalog')
      .set(headers(ipA))
      .expect(200);
    await request(app.getHttpServer())
      .get('/other/catalog')
      .set(headers(ipB))
      .expect(200);
    await request(app.getHttpServer())
      .get('/other/catalog')
      .set(headers('203.0.113.12'))
      .expect(429);
  });

  async function beforeDisabledApp() {
    const module = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ limit: 2, ttl: 60_000 }])],
      controllers: [OtherController],
      providers: [{ provide: APP_GUARD, useClass: CatalogThrottlerGuard }],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  }
});

describe('SSR catalog secret configuration', () => {
  it.each([undefined, '', secret])(
    'accepts an optional valid secret',
    (value) => {
      expect(() => validateSsrCatalogSecret(value)).not.toThrow();
    },
  );
  it.each(['short', ` ${secret}`, `${secret}\n`, 123, null])(
    'rejects invalid configuration',
    (value) => {
      expect(() => validateSsrCatalogSecret(value)).toThrow(
        'SSR_CATALOG_SECRET',
      );
    },
  );
});
