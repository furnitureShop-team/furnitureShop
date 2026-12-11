import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BannersModule } from '../src/banners/banners.module.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/common/guards/roles.guard.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { ConfigModule } from '@nestjs/config';

describe('Banner scheduling in PostgreSQL', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const titlePrefix = `Task 146 ${randomUUID()} `;
  const image = 'http://localhost:3001/static/demo/banner.webp';
  const start = '2026-11-01T05:45:00.123Z';
  const end = '2026-11-01T06:15:00.456Z';

  beforeAll(async () => {
    vi.stubEnv('PUBLIC_API_URL', 'http://localhost:3001');
    const guard = { canActivate: () => true };
    const moduleFixture = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), BannersModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(guard)
      .overrideGuard(RolesGuard)
      .useValue(guard)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    try {
      await prisma?.banner.deleteMany({
        where: { title: { startsWith: titlePrefix } },
      });
    } finally {
      await app?.close();
      vi.unstubAllEnvs();
    }
  });

  it('persists, validates, and clears schedule bounds through PATCH', async () => {
    const server = app.getHttpServer();
    const title = `${titlePrefix}Round trip`;
    const response = await request(server)
      .post('/banners')
      .send({
        title,
        image,
        startsAt: '2026-11-01T01:45:00.123-04:00',
        endsAt: '2026-11-01T01:15:00.456-05:00',
      })
      .expect(201);
    expect(response.body).toMatchObject({ startsAt: start, endsAt: end });
    const id: string = response.body.id;
    const route = `/banners/${id}`;
    const where = { id };

    const updated = await request(server)
      .patch(route)
      .field('endsAt', 'null')
      .expect(200);
    expect(updated.body).toMatchObject({ id, startsAt: start, endsAt: null });
    await expect(
      prisma.banner.findUniqueOrThrow({ where }),
    ).resolves.toMatchObject({
      startsAt: new Date(start),
      endsAt: null,
    });

    const restored = await request(server)
      .patch(route)
      .send({ endsAt: end })
      .expect(200);
    expect(restored.body).toMatchObject({ id, startsAt: start, endsAt: end });
    const persisted = await prisma.banner.findUniqueOrThrow({ where });
    expect(persisted).toMatchObject({
      startsAt: new Date(start),
      endsAt: new Date(end),
    });

    const rejected = await request(server)
      .patch(route)
      .send({ title: `${title} rejected`, endsAt: '2026-11-01T05:45:00.122Z' })
      .expect(400);
    expect(rejected.body).toMatchObject({
      message: 'endsAt must be later than startsAt',
    });
    await expect(prisma.banner.findUniqueOrThrow({ where })).resolves.toEqual(
      persisted,
    );

    const cleared = await request(server)
      .patch(route)
      .send({ startsAt: null, endsAt: null })
      .expect(200);
    expect(cleared.body).toMatchObject({ id, startsAt: null, endsAt: null });
    await expect(
      prisma.banner.findUniqueOrThrow({ where }),
    ).resolves.toMatchObject({
      startsAt: null,
      endsAt: null,
    });
  });

  it('returns the right IDs at both boundaries and includes every fixture in the admin list', async () => {
    const fixtures = [
      { key: 'bounded', startsAt: start, endsAt: end, isActive: true },
      { key: 'start-only', startsAt: start, endsAt: null, isActive: true },
      { key: 'end-only', startsAt: null, endsAt: end, isActive: true },
      { key: 'always', startsAt: null, endsAt: null, isActive: true },
      { key: 'disabled', startsAt: start, endsAt: end, isActive: false },
    ].map(({ key, startsAt, endsAt, isActive }) => ({
      id: randomUUID(),
      key,
      title: titlePrefix + key,
      image,
      isActive,
      startsAt: startsAt && new Date(startsAt),
      endsAt: endsAt && new Date(endsAt),
    }));

    await prisma.banner.createMany({
      data: fixtures.map(({ key: _key, ...banner }) => banner),
    });
    const idsByKey = new Map(fixtures.map(({ key, id }) => [key, id]));
    const fixtureIds = new Set<string>(idsByKey.values());
    const ownIds = (body: { id: string }[]) =>
      body
        .map(({ id }) => id)
        .filter((id) => fixtureIds.has(id))
        .sort();

    const cases = [
      ['2026-11-01T05:45:00.122Z', ['end-only', 'always']],
      [start, ['bounded', 'start-only', 'end-only', 'always']],
      [
        '2026-11-01T06:00:00.000Z',
        ['bounded', 'start-only', 'end-only', 'always'],
      ],
      [end, ['start-only', 'always']],
      ['2026-11-01T06:15:00.457Z', ['start-only', 'always']],
    ] as const;

    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (const [instant, visible] of cases) {
        vi.setSystemTime(new Date(instant));
        const response = await request(app.getHttpServer())
          .get('/banners')
          .expect(200);
        expect(ownIds(response.body), instant).toEqual(
          visible.map((key) => idsByKey.get(key)).sort(),
        );
      }

      const admin = await request(app.getHttpServer())
        .get('/banners/admin')
        .expect(200);
      expect(ownIds(admin.body)).toEqual([...fixtureIds].sort());
      expect(admin.body).toContainEqual(
        expect.objectContaining({
          id: idsByKey.get('disabled'),
          isActive: false,
          startsAt: start,
          endsAt: end,
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
