import 'reflect-metadata';
import { NotFoundException } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readdir, readFile, rm } from 'node:fs/promises';
import sharp from 'sharp';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { BannersController } from '../src/banners/banners.controller.js';
import { BannersService } from '../src/banners/banners.service.js';
import { ProductsController } from '../src/products/products.controller.js';
import { ProductsService } from '../src/products/products.service.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/common/guards/roles.guard.js';
import { configureApp } from '../src/configure-app.js';
import { MAX_IMAGE_BYTES } from '../src/common/utils/uploaded-image.js';
import { animatedPngFixture } from './fixtures/animated-png.js';
import {
  publicAssetsDirectory,
  resolvePublicAssetPath,
} from '../src/common/utils/public-assets.js';
import { ConfigService } from '@nestjs/config';

vi.mock('../src/common/utils/public-assets.js', async () => {
  const { mkdtemp } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const root = await mkdtemp(join(tmpdir(), 'task-171-uploads-'));

  return {
    publicAssetsDirectory: root,
    resolvePublicAssetPath: (...segments: string[]) => join(root, ...segments),
  };
});

describe('image upload HTTP routes', () => {
  let app: INestApplication;
  const origin = 'https://assets.example.test';
  const products = { addImage: vi.fn() };
  const banners = { create: vi.fn(), update: vi.fn(), updateImage: vi.fn() };
  const config = { getOrThrow: vi.fn(() => origin) };
  const routes = [
    {
      method: 'post',
      path: '/products/product-1/images',
      status: 201,
      folder: 'products',
    },
    { method: 'post', path: '/banners', status: 201, folder: 'banners' },
    {
      method: 'patch',
      path: '/banners/banner-1',
      status: 200,
      folder: 'banners',
    },
    {
      method: 'post',
      path: '/banners/banner-1/image',
      status: 201,
      folder: 'banners',
    },
  ] as const;
  const fixtures = new Map<string, Buffer>();

  beforeAll(async () => {
    fixtures.set('apng', await animatedPngFixture());
    for (const format of ['jpeg', 'png', 'webp', 'avif', 'gif'] as const) {
      fixtures.set(
        format,
        await sharp({
          create: { width: 4, height: 4, channels: 3, background: '#abcdef' },
        })
          .toFormat(format)
          .toBuffer(),
      );
    }

    const guard = { canActivate: () => true };
    const module = await Test.createTestingModule({
      controllers: [ProductsController, BannersController],
      providers: [
        { provide: ProductsService, useValue: products },
        { provide: BannersService, useValue: banners },
        { provide: ConfigService, useValue: config },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(guard)
      .overrideGuard(RolesGuard)
      .useValue(guard)
      .compile();

    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    config.getOrThrow.mockReturnValue(origin);
    vi.stubEnv('PUBLIC_API_URL', origin);
    products.addImage.mockImplementation(async (_id: string, url: string) => ({
      url,
    }));
    banners.create.mockImplementation(async (_dto: unknown, image: string) => ({
      image,
    }));
    banners.update.mockImplementation(
      async (_id: string, _dto: unknown, image: string) => ({ image }),
    );
    banners.updateImage.mockImplementation(
      async (_id: string, image: string) => ({ image }),
    );
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(resolvePublicAssetPath('uploads'), {
      recursive: true,
      force: true,
    });
  });

  afterAll(async () => {
    await app?.close();
    await rm(publicAssetsDirectory, { recursive: true, force: true });
  });

  async function files() {
    return (await readdir(publicAssetsDirectory, { recursive: true })).sort();
  }

  function expectNoPersistence() {
    expect(products.addImage).not.toHaveBeenCalled();
    expect(banners.create).not.toHaveBeenCalled();
    expect(banners.update).not.toHaveBeenCalled();
    expect(banners.updateImage).not.toHaveBeenCalled();
  }

  describe.each(routes)('$method $path', (route) => {
    function upload(buffer: Buffer) {
      return request(app.getHttpServer())
        [route.method](route.path)
        .field('title', 'Upload test')
        .attach('image', buffer, {
          filename: 'untrusted.html',
          contentType: 'image/jpeg',
        });
    }

    it.each([
      ['jpeg', '.jpg'],
      ['png', '.png'],
      ['webp', '.webp'],
      ['avif', '.avif'],
    ] as const)(
      'stores %s using its detected extension',
      async (format, extension) => {
        const response = await upload(fixtures.get(format)!).expect(
          route.status,
        );
        const url = response.body.url ?? response.body.image;
        expect(url).toMatch(
          new RegExp(
            `^${origin.replaceAll('.', '\\.')}\\/static\\/uploads\\/${route.folder}\\/[0-9a-f-]{36}\\${extension}$`,
          ),
        );
        const filename = new URL(url).pathname.split('/').at(-1)!;
        const buffer = await readFile(
          resolvePublicAssetPath('uploads', route.folder, filename),
        );
        await expect(sharp(buffer).raw().toBuffer()).resolves.toBeDefined();
      },
    );

    it.each(['html', 'svg', 'unknown', 'gif', 'apng', 'truncated-png'])(
      'rejects %s with no saved file',
      async (type) => {
        const buffer =
          type === 'gif' || type === 'apng'
            ? fixtures.get(type)!
            : type === 'truncated-png'
              ? fixtures.get('png')!.subarray(0, 35)
              : Buffer.from(
                  type === 'html'
                    ? '<html>not an image</html>'
                    : type === 'svg'
                      ? '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
                      : 'unknown content',
                );
        await upload(buffer).expect(400);
        expectNoPersistence();
        expect(await files()).toEqual([]);
      },
    );

    it('rejects oversized uploads before persistence', async () => {
      await upload(Buffer.alloc(MAX_IMAGE_BYTES + 1)).expect(413);
      expectNoPersistence();
      expect(await files()).toEqual([]);
    });

    it('accepts a valid image exactly at the multipart 5 MiB boundary', async () => {
      const png = fixtures.get('png')!;
      await upload(
        Buffer.concat([png, Buffer.alloc(MAX_IMAGE_BYTES - png.length)]),
      ).expect(route.status);
    });

    it('accepts a valid image just below the multipart byte boundary', async () => {
      const png = fixtures.get('png')!;
      const padded = Buffer.concat([
        png,
        Buffer.alloc(MAX_IMAGE_BYTES - 1 - png.length),
      ]);
      await upload(padded).expect(route.status);
    });

    it('removes the new file when the service fails', async () => {
      const fail = async () => {
        throw new NotFoundException('Record not found');
      };
      products.addImage.mockImplementation(fail);
      banners.create.mockImplementation(fail);
      banners.update.mockImplementation(fail);
      banners.updateImage.mockImplementation(fail);

      await upload(fixtures.get('png')!).expect(404);
      expect(
        (await files()).filter((path) => /\.(png|jpg|webp|avif)$/.test(path)),
      ).toEqual([]);
    });
  });
});
