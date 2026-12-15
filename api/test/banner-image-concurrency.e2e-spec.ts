import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { fork, type ChildProcess } from 'node:child_process';
import { access, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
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
import { ConfigModule } from '@nestjs/config';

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
    const module = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), BannersModule],
    })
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
    await prisma.bannerImageDeletion.deleteMany({
      where: { fileKey: { in: [...files].map((path) => basename(path)) } },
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
    'rejects %s while a committed deletion is still pending',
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
        await expect(access(stored.path)).resolves.toBeUndefined();
        expect(await reference).toMatchObject({ status: 400 });
        expect(
          await prisma.bannerImageDeletion.findUnique({
            where: { fileKey: basename(stored.path) },
          }),
        ).not.toBeNull();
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

  it.each(['replace', 'delete'] as const)(
    'preserves a file shared through a legacy HTTPS origin during %s',
    async (operation) => {
      const stored = await image();
      const owner = await app.get(BannersService).create({
        title: prefix + 'owner',
        image: stored.url,
      });
      const legacyUrl = stored.url.replace(
        origin,
        'https://old-assets.example',
      );
      const legacy = await secondClient.banner.create({
        data: { title: prefix + 'legacy', image: legacyUrl },
      });

      if (operation === 'replace') {
        await request(app.getHttpServer())
          .patch(`/banners/${owner.id}`)
          .send({ image: demo })
          .expect(200);
      } else {
        await request(app.getHttpServer())
          .delete(`/banners/${owner.id}`)
          .expect(204);
      }

      expect((await secondService.findOne(legacy.id)).image).toBe(legacyUrl);
      await request(app.getHttpServer())
        .get(new URL(legacyUrl).pathname)
        .expect(200);
      expect(
        await prisma.bannerImageDeletion.findUnique({
          where: { fileKey: basename(stored.path) },
        }),
      ).toBeNull();
    },
  );

  it('prevents a concurrent PATCH after the transaction timeout while unlink is paused in another API process', async () => {
    const stored = await image();
    const owner = await app.get(BannersService).create({
      title: prefix + 'owner',
      image: stored.url,
    });
    const other = await secondService.create({
      title: prefix + 'other',
      image: demo,
    });
    const workers: ChildProcess[] = [];

    function startWorker(pausedFilename = '') {
      const child = fork(
        fileURLToPath(
          new URL('./fixtures/banner-image-api.mjs', import.meta.url),
        ),
        [],
        {
          env: { ...process.env, TASK171_PAUSE_UNLINK: pausedFilename },
          stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        },
      );
      workers.push(child);
      let output = '';
      child.stdout?.on('data', (chunk) => {
        output = (output + String(chunk)).slice(-4000);
      });
      child.stderr?.on('data', (chunk) => {
        output = (output + String(chunk)).slice(-4000);
      });
      const deleting = barrier();
      const ready = new Promise<string>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`API worker did not start: ${output}`)),
          10_000,
        );
        child.on('message', (message: { event: string; port?: number }) => {
          if (message.event === 'deleting') deleting.resolve();
          if (message.event === 'ready') {
            clearTimeout(timer);
            resolve(`http://127.0.0.1:${message.port}`);
          }
        });
        child.once('error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
        child.once('exit', (code) => {
          clearTimeout(timer);
          reject(new Error(`API worker exited (${code}): ${output}`));
        });
      });
      return { child, ready, deleting: deleting.promise };
    }

    const cleaner = startWorker(basename(stored.path));
    const writer = startWorker();
    let cleanup: Promise<Response> | undefined;
    try {
      const [cleanerUrl, writerUrl] = await Promise.all([
        cleaner.ready,
        writer.ready,
      ]);
      cleanup = fetch(`${cleanerUrl}/banners/${owner.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: demo }),
        signal: AbortSignal.timeout(10_000),
      });
      await Promise.race([
        cleaner.deleting,
        cleanup.then(() => {
          throw new Error(
            'Cleanup completed without reaching the unlink barrier',
          );
        }),
      ]);

      // Exceed the worker's real 1s Prisma transaction timeout, then prove that
      // PostgreSQL has released the lock while the physical file still exists.
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await vi.waitFor(
        async () => {
          const locks = await prisma.$queryRaw<{ count: bigint }[]>`
          SELECT count(*) FROM pg_locks
          WHERE locktype = 'advisory' AND classid = 171 AND objid = 1 AND granted
        `;
          expect(Number(locks[0].count)).toBe(0);
        },
        { timeout: 2000 },
      );
      await request(writerUrl).get(new URL(stored.url).pathname).expect(200);
      await request(writerUrl)
        .patch(`/banners/${other.id}`)
        .send({ image: stored.url })
        .expect(400);
      expect((await secondService.findOne(other.id)).image).toBe(demo);

      cleaner.child.send('release');
      expect((await cleanup).status).toBe(200);
      await request(writerUrl).get(new URL(stored.url).pathname).expect(404);
      expect(await prisma.banner.count({ where: { image: stored.url } })).toBe(
        0,
      );
    } finally {
      if (cleaner.child.connected) cleaner.child.send('release');
      await cleanup?.catch(() => {});
      await Promise.all(
        workers.map(
          (child) =>
            new Promise<void>((resolve) => {
              if (child.exitCode !== null || child.signalCode !== null) {
                resolve();
                return;
              }
              const timer = setTimeout(() => {
                child.kill();
              }, 3000);
              child.once('exit', () => {
                clearTimeout(timer);
                resolve();
              });
              if (child.connected) child.send('stop');
              else child.kill();
            }),
        ),
      );
    }
  }, 20_000);
});
