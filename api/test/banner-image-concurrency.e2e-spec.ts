import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import request from 'supertest';
import sharp from 'sharp';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { BannersModule } from '../src/banners/banners.module.js';
import { BannersService } from '../src/banners/banners.service.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/common/guards/roles.guard.js';
import { configureApp } from '../src/configure-app.js';
import { configureStaticAssets } from '../src/common/utils/static-assets.js';
import { resolvePublicAssetPath } from '../src/common/utils/public-assets.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const hooks = vi.hoisted(() => ({
  beforeDelete: undefined as undefined | (() => Promise<void>),
}));

function barrier() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

vi.mock('../src/banners/banner-image-storage.js', async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import('../src/banners/banner-image-storage.js')
    >();
  return {
    ...original,
    deleteStoredBannerImage: async (
      ...args: Parameters<typeof original.deleteStoredBannerImage>
    ) => {
      await hooks.beforeDelete?.();
      return original.deleteStoredBannerImage(...args);
    },
  };
});

describe('banner image references in PostgreSQL', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let secondClient: PrismaService;
  let secondService: BannersService;
  const prefix = `Task 171 concurrency ${randomUUID()} `;
  const origin = 'http://localhost:3001';
  const demo = `${origin}/static/demo/banner.webp`;
  const files = new Set<string>();

  beforeAll(async () => {
    vi.stubEnv('PUBLIC_API_URL', origin);
    const module = await Test.createTestingModule({ imports: [BannersModule] })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication<NestExpressApplication>();
    configureStaticAssets(app);
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    // A separate pool represents another API instance, not an in-process mutex.
    secondClient = new PrismaService();
    await secondClient.$connect();
    secondService = new BannersService(secondClient);
  });

  afterEach(async () => {
    hooks.beforeDelete = undefined;
    await prisma.banner.deleteMany({
      where: { title: { startsWith: prefix } },
    });
    await Promise.all([...files].map((path) => rm(path, { force: true })));
    files.clear();
  });

  afterAll(async () => {
    await secondClient?.$disconnect();
    await app?.close();
    vi.unstubAllEnvs();
  });

  async function image() {
    const filename = `${randomUUID()}.png`;
    const path = resolvePublicAssetPath('uploads', 'banners', filename);
    await mkdir(resolvePublicAssetPath('uploads', 'banners'), {
      recursive: true,
    });
    await writeFile(
      path,
      await sharp({
        create: { width: 2, height: 2, channels: 3, background: '#123456' },
      })
        .png()
        .toBuffer(),
    );
    files.add(path);
    return { url: `${origin}/static/uploads/banners/${filename}`, path };
  }

  it('preserves a file shared by references committed by different clients', async () => {
    const stored = await image();
    const owner = await app
      .get(BannersService)
      .create({ title: prefix + 'owner', image: stored.url });
    const shared = await secondService.create({
      title: prefix + 'shared',
      image: stored.url,
    });
    await request(app.getHttpServer())
      .patch(`/banners/${owner.id}`)
      .send({ image: demo })
      .expect(200);
    await request(app.getHttpServer())
      .get(new URL(stored.url).pathname)
      .expect(200);
    await secondService.remove(shared.id);
    await expect(access(stored.path)).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it.each(['create', 'update', 'updateImage'] as const)(
    'serializes %s with cleanup and rejects a reference after deletion',
    async (operation) => {
      const stored = await image();
      const owner = await app
        .get(BannersService)
        .create({ title: prefix + 'owner', image: stored.url });
      const other = await secondService.create({
        title: prefix + 'other',
        image: demo,
      });
      const deleting = barrier();
      const release = barrier();
      hooks.beforeDelete = async () => {
        deleting.resolve();
        await release.promise;
      };
      const removing = request(app.getHttpServer())
        .patch(`/banners/${owner.id}`)
        .send({ image: demo })
        .expect(200)
        .then((result) => result);
      let reference: Promise<unknown> | undefined;
      try {
        await deleting.promise;
        reference = (
          operation === 'create'
            ? secondService.create({ title: prefix + 'new', image: stored.url })
            : operation === 'update'
              ? secondService.update(other.id, { image: stored.url })
              : secondService.updateImage(other.id, stored.url)
        ).then(
          () => 'unexpected success',
          (error: Error) => error,
        );
        // Wait for PostgreSQL to prove the second client is actually waiting.
        await vi.waitFor(
          async () => {
            const rows = await prisma.$queryRaw<
              { count: bigint }[]
            >`SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND classid = 171 AND objid = 1 AND NOT granted`;
            expect(Number(rows[0].count)).toBeGreaterThan(0);
          },
          { timeout: 2000 },
        );
      } finally {
        release.resolve();
        await removing;
      }
      expect(await reference).toMatchObject({ status: 400 });
      expect(await prisma.banner.count({ where: { image: stored.url } })).toBe(
        0,
      );
      await request(app.getHttpServer())
        .get(new URL(stored.url).pathname)
        .expect(404);
    },
  );
});
