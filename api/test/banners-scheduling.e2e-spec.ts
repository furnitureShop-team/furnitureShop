import {
  ExecutionContext,
  INestApplication,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma, Role, type Banner } from '@prisma/client';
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
import { BannersModule } from '../src/banners/banners.module.js';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { access, rm } from 'node:fs/promises';
import { resolvePublicAssetPath } from '../src/common/utils/public-assets.js';
import sharp from 'sharp';
import { ConfigModule } from '@nestjs/config';

describe('Banner scheduling HTTP API', () => {
  let app: INestApplication;

  let imageBuffer: Buffer;

  function getUploadedImagePath(imageUrl: string): string {
    const pathname = new URL(imageUrl).pathname;

    const filename = pathname.match(
      /^\/static\/uploads\/banners\/([0-9a-f-]{36}\.(?:png|jpg|webp|avif))$/i,
    )?.[1];

    if (!filename) {
      throw new Error('Unexpected uploaded image URL');
    }

    return resolvePublicAssetPath('uploads', 'banners', filename);
  }

  const prisma = {
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    bannerImageDeletion: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    banner: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      count: vi.fn(),
    },
  };

  const existingBanner = {
    id: 'banner-1',
    placement: 'SLIDER',
    title: 'Existing banner',
    titleKy: null,
    titleEn: null,
    subtitle: null,
    subtitleKy: null,
    subtitleEn: null,
    buttonText: null,
    buttonTextKy: null,
    buttonTextEn: null,
    image: 'https://example.com/banner.webp',
    alt: 'Existing alt',
    altKy: null,
    altEn: null,
    link: '/catalog',
    isActive: true,
    sortOrder: 0,
    startsAt: new Date('2026-11-01T00:00:00.000Z'),
    endsAt: new Date('2026-11-20T00:00:00.000Z'),
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-01T00:00:00.000Z'),
  } satisfies Banner;

  const validBanner = {
    title: 'Scheduled banner',
    image: 'http://localhost:3001/static/demo/banner.webp',
  };

  const start = '2026-11-10T00:00:00.000Z';
  const end = '2026-11-15T00:00:00.000Z';

  const authGuard = {
    canActivate(context: ExecutionContext) {
      const httpRequest = context.switchToHttp().getRequest<{
        headers: { authorization?: string };
        user?: { id: string; role: Role };
      }>();

      const authorization = httpRequest.headers.authorization;

      if (authorization === 'Bearer admin-token') {
        httpRequest.user = {
          id: 'admin-1',
          role: Role.ADMIN,
        };
        return true;
      }

      if (authorization === 'Bearer user-token') {
        httpRequest.user = {
          id: 'user-1',
          role: Role.USER,
        };
        return true;
      }

      throw new UnauthorizedException();
    },
  };

  beforeAll(async () => {
    imageBuffer = await sharp({
      create: { width: 4, height: 4, channels: 3, background: '#abcdef' },
    })
      .png()
      .toBuffer();

    vi.stubEnv('PUBLIC_API_URL', 'http://localhost:3001');
    const moduleFixture = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true }), BannersModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .overrideGuard(JwtAuthGuard)
      .useValue(authGuard)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation((work) => work(prisma));
    prisma.$executeRaw.mockResolvedValue(0);
    prisma.bannerImageDeletion.findUnique.mockResolvedValue(null);
    prisma.bannerImageDeletion.upsert.mockResolvedValue({});
    prisma.banner.count.mockResolvedValue(0);

    prisma.banner.create.mockResolvedValue({
      id: 'created-banner',
    });

    prisma.banner.findUnique.mockResolvedValue(existingBanner);

    prisma.banner.update.mockResolvedValue({
      id: 'banner-1',
    });

    prisma.banner.findMany.mockResolvedValue([]);
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('creates a banner without schedule dates', async () => {
    await request(app.getHttpServer())
      .post('/banners')
      .set('Authorization', 'Bearer admin-token')
      .send(validBanner)
      .expect(201);

    expect(prisma.banner.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        startsAt: null,
        endsAt: null,
      }),
    });
  });

  describe.each(['JSON', 'multipart'] as const)(
    'banner image policy via %s',
    (transport) => {
      it.each([
        'https://external.example/banner.webp',
        'http://localhost:3001/static/uploads/products/product.webp',
        'http://localhost:3001/static/demo/banner.webp?version=1',
      ])('rejects creating a banner with %s', async (image) => {
        const post = request(app.getHttpServer())
          .post('/banners')
          .set('Authorization', 'Bearer admin-token');
        const body = { title: 'Invalid image policy', image };
        if (transport === 'JSON') post.send(body);
        else post.field(body);
        await post.expect(400);
        expect(prisma.banner.create).not.toHaveBeenCalled();
      });

      it('rejects an external replacement without touching the saved banner', async () => {
        const patch = request(app.getHttpServer())
          .patch('/banners/banner-1')
          .set('Authorization', 'Bearer admin-token');
        const body = { image: 'https://external.example/new-banner.webp' };
        if (transport === 'JSON') patch.send(body);
        else patch.field(body);
        await patch.expect(400);
        expect(prisma.banner.update).not.toHaveBeenCalled();
        expect(prisma.banner.count).not.toHaveBeenCalled();
      });

      it('allows editing a legacy banner with its unchanged external image', async () => {
        const patch = request(app.getHttpServer())
          .patch('/banners/banner-1')
          .set('Authorization', 'Bearer admin-token');
        const body = {
          title: 'Updated legacy banner',
          image: existingBanner.image,
        };
        if (transport === 'JSON') patch.send(body);
        else patch.field(body);
        await patch.expect(200);
        expect(prisma.banner.update).toHaveBeenCalledWith({
          where: { id: 'banner-1' },
          data: expect.objectContaining(body),
        });
        expect(prisma.banner.count).not.toHaveBeenCalled();
      });
    },
  );

  it('creates a banner with valid schedule dates', async () => {
    prisma.banner.create.mockImplementationOnce(
      ({ data }: { data: Partial<Banner> }) => ({ ...existingBanner, ...data }),
    );

    const response = await request(app.getHttpServer())
      .post('/banners')
      .set('Authorization', 'Bearer admin-token')
      .send({
        ...validBanner,
        startsAt: '2026-11-10T06:00:00.123+06:00',
        endsAt: end,
      })
      .expect(201);

    expect(prisma.banner.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        startsAt: new Date('2026-11-10T00:00:00.123Z'),
        endsAt: new Date(end),
      }),
    });
    expect(response.body).toMatchObject({
      startsAt: '2026-11-10T00:00:00.123Z',
      endsAt: end,
    });
  });

  it('creates a banner with an open end via multipart', async () => {
    await request(app.getHttpServer())
      .post('/banners')
      .set('Authorization', 'Bearer admin-token')
      .field({ ...validBanner, startsAt: start, endsAt: 'null' })
      .expect(201);

    expect(prisma.banner.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        startsAt: new Date(start),
        endsAt: null,
      }),
    });
  });

  it.each([
    {
      name: 'invalid ISO date',
      dates: { startsAt: 'not-a-date' },
    },
    {
      name: 'equal dates',
      dates: { startsAt: start, endsAt: start },
    },
    {
      name: 'equal instants with different offsets',
      dates: { startsAt: start, endsAt: '2026-11-09T19:00:00-05:00' },
    },
    {
      name: 'reversed dates',
      dates: { startsAt: end, endsAt: start },
    },
    {
      name: 'invalid leap day',
      dates: { startsAt: '2025-02-29T10:00:00.000Z' },
    },
    {
      name: 'invalid month',
      dates: { startsAt: '2026-13-01T10:00:00.000Z' },
    },
    {
      name: 'date without time',
      dates: { startsAt: '2026-11-10' },
    },
    {
      name: 'date without timezone',
      dates: { startsAt: '2026-11-10T10:00:00' },
    },
    {
      name: 'ISO week format',
      dates: { startsAt: '2026-W45' },
    },
    { name: 'JSON string null', dates: { startsAt: 'null' } },
  ])('rejects creation with $name', async ({ dates }) => {
    await request(app.getHttpServer())
      .post('/banners')
      .set('Authorization', 'Bearer admin-token')
      .send({ ...validBanner, ...dates })
      .expect(400);

    expect(prisma.banner.create).not.toHaveBeenCalled();
  });

  it('rejects creation without an image', async () => {
    await request(app.getHttpServer())
      .post('/banners')
      .set('Authorization', 'Bearer admin-token')
      .send({ title: 'No image' })
      .expect(400);

    expect(prisma.banner.create).not.toHaveBeenCalled();
  });

  it('updates a banner with valid schedule dates', async () => {
    await request(app.getHttpServer())
      .patch('/banners/banner-1')
      .set('Authorization', 'Bearer admin-token')
      .send({
        startsAt: start,
        endsAt: end,
      })
      .expect(200);

    expect(prisma.banner.update).toHaveBeenCalledWith({
      where: { id: 'banner-1' },
      data: expect.objectContaining({
        startsAt: new Date(start),
        endsAt: new Date(end),
      }),
    });
  });

  it.each([end, null])(
    'updates only the end date to %j and preserves the start date',
    async (endsAt) => {
      prisma.banner.update.mockImplementationOnce(
        ({ data }: { data: Partial<Banner> }) =>
          Promise.resolve({ ...existingBanner, endsAt: data.endsAt }),
      );

      const response = await request(app.getHttpServer())
        .patch('/banners/banner-1')
        .set('Authorization', 'Bearer admin-token')
        .send({ endsAt })
        .expect(200);

      expect(prisma.banner.update).toHaveBeenCalledWith({
        where: { id: 'banner-1' },
        data: expect.objectContaining({
          startsAt: undefined,
          endsAt: endsAt && new Date(endsAt),
        }),
      });
      expect(response.body).toMatchObject({
        startsAt: existingBanner.startsAt.toISOString(),
        endsAt,
      });
    },
  );

  it('returns HTTP 400 when database rejects a concurrent schedule update', async () => {
    prisma.banner.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError(
        'Check constraint failed: Banner_period_valid',
        {
          code: 'P2004',
          clientVersion: '6.19.3',
          meta: {
            database_error: 'Check constraint failed: Banner_period_valid',
          },
        },
      ),
    );

    const response = await request(app.getHttpServer())
      .patch('/banners/banner-1')
      .set('Authorization', 'Bearer admin-token')
      .send({
        startsAt: '2026-11-12T00:00:00.000Z',
      })
      .expect(400);

    expect(response.body.message).toBe('endsAt must be later than startsAt');

    expect(prisma.banner.update).toHaveBeenCalledOnce();
  });

  it('returns HTTP 400 for an unknown Prisma schedule constraint error', async () => {
    prisma.banner.update.mockRejectedValueOnce(
      new Prisma.PrismaClientUnknownRequestError(
        'new row for relation "Banner" violates check constraint "Banner_period_valid"',
        {
          clientVersion: '6.19.3',
        },
      ),
    );

    const response = await request(app.getHttpServer())
      .patch('/banners/banner-1')
      .set('Authorization', 'Bearer admin-token')
      .send({
        startsAt: '2026-11-12T00:00:00.000Z',
      })
      .expect(400);

    expect(response.body.message).toBe('endsAt must be later than startsAt');

    expect(prisma.banner.update).toHaveBeenCalledOnce();
  });

  it('rejects a non-existent calendar date', async () => {
    await request(app.getHttpServer())
      .post('/banners')
      .set('Authorization', 'Bearer admin-token')
      .send({
        title: 'Invalid date banner',
        image: 'https://example.com/banner.webp',
        startsAt: '2026-02-30T10:00:00.000Z',
      })
      .expect(400);

    expect(prisma.banner.create).not.toHaveBeenCalled();
  });

  it.each([
    {
      transport: 'JSON',
      alt: '',
      link: '   ',
      expected: { alt: null, link: null },
    },
    {
      transport: 'multipart',
      alt: '   ',
      link: '',
      expected: { alt: null, link: null },
    },
    {
      transport: 'JSON',
      alt: ' Summer collection ',
      link: ' /catalog/summer ',
      expected: { alt: 'Summer collection', link: '/catalog/summer' },
    },
  ])(
    'creates a banner with optional text $expected via $transport',
    async ({ transport, alt, link, expected }) => {
      const post = request(app.getHttpServer())
        .post('/banners')
        .set('Authorization', 'Bearer admin-token');

      if (transport === 'multipart') {
        post.field({ ...validBanner, alt, link });
      } else {
        post.send({ ...validBanner, alt, link });
      }

      await post.expect(201);

      expect(prisma.banner.create).toHaveBeenCalledWith({
        data: expect.objectContaining(expected),
      });
    },
  );

  describe.each(['JSON', 'multipart'] as const)(
    '%s banner text updates',
    (transport) => {
      it.each([
        { name: 'clears only alt', fields: { alt: null } },
        { name: 'clears only link', fields: { link: null } },
        { name: 'clears both fields', fields: { alt: null, link: null } },
        { name: 'preserves omitted fields', fields: {} },
        {
          name: 'updates populated fields, including literal null alt text',
          fields: { alt: 'null', link: '/catalog/new' },
        },
      ])(
        '$name and preserves the schedule after reload',
        async ({ fields }) => {
          let storedBanner: Banner = { ...existingBanner };
          let uploadedPath: string | undefined;
          prisma.banner.update.mockImplementation(
            async ({ data }: { data: Partial<Banner> }) => {
              if (data.image) uploadedPath = getUploadedImagePath(data.image);
              storedBanner = {
                ...storedBanner,
                ...Object.fromEntries(
                  Object.entries(data).filter(
                    ([, value]) => value !== undefined,
                  ),
                ),
              };
              return storedBanner;
            },
          );
          prisma.banner.findMany.mockImplementation(async () => [storedBanner]);

          const title = 'Updated title';
          const patch = request(app.getHttpServer())
            .patch('/banners/banner-1')
            .set('Authorization', 'Bearer admin-token');

          try {
            if (transport === 'multipart') {
              patch.field('title', title);
              for (const [field, value] of Object.entries(fields)) {
                patch.field(field, value === null ? 'null' : ` ${value} `);
              }
              patch.attach('image', imageBuffer, {
                filename: 'banner.png',
                contentType: 'image/png',
              });
            } else {
              patch.send({ title, ...fields });
            }

            await patch.expect(200);

            expect(prisma.banner.update).toHaveBeenCalledExactlyOnceWith({
              where: { id: existingBanner.id },
              data: expect.objectContaining({
                title,
                alt: fields.alt,
                link: fields.link,
                startsAt: undefined,
                endsAt: undefined,
                image:
                  transport === 'multipart'
                    ? expect.stringContaining('/static/uploads/banners/')
                    : undefined,
              }),
            });

            const response = await request(app.getHttpServer())
              .get('/banners/admin')
              .set('Authorization', 'Bearer admin-token')
              .expect(200);

            expect(response.body).toEqual([
              {
                ...existingBanner,
                title,
                ...fields,
                image: storedBanner.image,
                startsAt: existingBanner.startsAt.toISOString(),
                endsAt: existingBanner.endsAt.toISOString(),
                createdAt: existingBanner.createdAt.toISOString(),
                updatedAt: existingBanner.updatedAt.toISOString(),
              },
            ]);
          } finally {
            if (uploadedPath) await rm(uploadedPath, { force: true });
          }
        },
      );
    },
  );

  it('rejects the JSON string "null" as an invalid link', async () => {
    await request(app.getHttpServer())
      .patch('/banners/banner-1')
      .set('Authorization', 'Bearer admin-token')
      .send({ link: 'null' })
      .expect(400);

    expect(prisma.banner.update).not.toHaveBeenCalled();
  });

  it('clears both schedule dates with null', async () => {
    await request(app.getHttpServer())
      .patch('/banners/banner-1')
      .set('Authorization', 'Bearer admin-token')
      .send({ startsAt: null, endsAt: null })
      .expect(200);

    expect(prisma.banner.update).toHaveBeenCalledWith({
      where: { id: 'banner-1' },
      data: expect.objectContaining({
        startsAt: null,
        endsAt: null,
      }),
    });
  });

  it.each([
    {
      name: 'invalid ISO date',
      dates: { endsAt: 'invalid-date' },
    },
    {
      name: 'equal dates',
      dates: { startsAt: start, endsAt: start },
    },
    {
      name: 'reversed dates',
      dates: { startsAt: end, endsAt: start },
    },
    {
      name: 'invalid leap day',
      dates: { startsAt: '2025-02-29T10:00:00.000Z' },
    },
    {
      name: 'invalid month',
      dates: { startsAt: '2026-13-01T10:00:00.000Z' },
    },
    {
      name: 'date without time',
      dates: { startsAt: '2026-11-10' },
    },
    {
      name: 'date without timezone',
      dates: { startsAt: '2026-11-10T10:00:00' },
    },
    {
      name: 'ISO week format',
      dates: { startsAt: '2026-W45' },
    },
    {
      name: 'end earlier than the saved start',
      dates: { endsAt: '2026-10-31T23:59:59.999Z' },
    },
    { name: 'JSON string null', dates: { endsAt: 'null' } },
  ])('rejects update with $name', async ({ dates }) => {
    await request(app.getHttpServer())
      .patch('/banners/banner-1')
      .set('Authorization', 'Bearer admin-token')
      .send(dates)
      .expect(400);

    expect(prisma.banner.update).not.toHaveBeenCalled();
  });

  it('allows ADMIN to see inactive banners', async () => {
    prisma.banner.findMany.mockResolvedValue([
      {
        id: 'inactive-banner',
        title: 'Inactive banner',
        isActive: false,
      },
    ]);

    const response = await request(app.getHttpServer())
      .get('/banners/admin')
      .set('Authorization', 'Bearer admin-token')
      .expect(200);

    expect(response.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'inactive-banner',
          isActive: false,
        }),
      ]),
    );

    expect(prisma.banner.findMany).toHaveBeenCalledWith(
      expect.not.objectContaining({
        where: expect.anything(),
      }),
    );
  });

  it('denies USER access to admin banners', async () => {
    await request(app.getHttpServer())
      .get('/banners/admin')
      .set('Authorization', 'Bearer user-token')
      .expect(403);

    expect(prisma.banner.findMany).not.toHaveBeenCalled();
  });

  it('denies anonymous access to admin banners', async () => {
    await request(app.getHttpServer()).get('/banners/admin').expect(401);
  });

  it('updates schedule and image in one multipart request', async () => {
    let uploadedPath: string | undefined;

    try {
      await request(app.getHttpServer())
        .patch('/banners/banner-1')
        .set('Authorization', 'Bearer admin-token')
        .field('title', 'Updated banner')
        .field('startsAt', '2026-11-10T00:00:00.000Z')
        .field('endsAt', '2026-11-15T00:00:00.000Z')
        .attach('image', imageBuffer, {
          filename: 'banner.png',
          contentType: 'image/png',
        })
        .expect(200);

      expect(prisma.banner.update).toHaveBeenCalledOnce();

      const args = prisma.banner.update.mock.calls[0][0];

      expect(args).toMatchObject({
        where: { id: 'banner-1' },
        data: {
          title: 'Updated banner',
          startsAt: new Date('2026-11-10T00:00:00.000Z'),
          endsAt: new Date('2026-11-15T00:00:00.000Z'),
          image: expect.stringContaining('/static/uploads/banners/'),
        },
      });

      uploadedPath = getUploadedImagePath(args.data.image);
      await expect(access(uploadedPath)).resolves.toBeUndefined();
    } finally {
      if (uploadedPath) {
        await rm(uploadedPath, { force: true });
      }
    }
  });

  it('clears dates using multipart null values', async () => {
    let uploadedPath: string | undefined;

    try {
      await request(app.getHttpServer())
        .patch('/banners/banner-1')
        .set('Authorization', 'Bearer admin-token')
        .field('startsAt', 'null')
        .field('endsAt', 'null')
        .attach('image', imageBuffer, {
          filename: 'banner.png',
          contentType: 'image/png',
        })
        .expect(200);

      const args = prisma.banner.update.mock.calls[0][0];

      expect(args.data).toMatchObject({
        startsAt: null,
        endsAt: null,
      });

      uploadedPath = getUploadedImagePath(args.data.image);
    } finally {
      if (uploadedPath) {
        await rm(uploadedPath, { force: true });
      }
    }
  });

  it('clears one date via multipart without sending the other date', async () => {
    await request(app.getHttpServer())
      .patch('/banners/banner-1')
      .set('Authorization', 'Bearer admin-token')
      .field('startsAt', 'null')
      .expect(200);

    expect(prisma.banner.update).toHaveBeenCalledWith({
      where: { id: 'banner-1' },
      data: expect.objectContaining({ startsAt: null, endsAt: undefined }),
    });
  });

  it('does not trim a multipart date null marker', async () => {
    await request(app.getHttpServer())
      .patch('/banners/banner-1')
      .set('Authorization', 'Bearer admin-token')
      .field('endsAt', ' null ')
      .expect(400);

    expect(prisma.banner.update).not.toHaveBeenCalled();
  });

  it('removes new uploaded file when database update fails', async () => {
    let uploadedPath: string | undefined;

    prisma.banner.update.mockImplementationOnce(
      async (args: { data: { image: string } }) => {
        uploadedPath = getUploadedImagePath(args.data.image);
        throw new Error('Database failure');
      },
    );

    try {
      await request(app.getHttpServer())
        .patch('/banners/banner-1')
        .set('Authorization', 'Bearer admin-token')
        .field('title', 'Failed update')
        .attach('image', imageBuffer, {
          filename: 'banner.png',
          contentType: 'image/png',
        })
        .expect(500);

      expect(prisma.banner.update).toHaveBeenCalledOnce();
      expect(uploadedPath).toBeDefined();

      if (!uploadedPath) {
        throw new Error('Image path was not captured');
      }

      await expect(access(uploadedPath)).rejects.toMatchObject({
        code: 'ENOENT',
      });
    } finally {
      if (uploadedPath) {
        await rm(uploadedPath, { force: true });
      }
    }
  });

  it('queries only active banners within their schedule', async () => {
    const response = await request(app.getHttpServer())
      .get('/banners')
      .expect(200);

    expect(response.body).toEqual([]);

    expect(prisma.banner.findMany).toHaveBeenCalledOnce();

    expect(prisma.banner.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          isActive: true,
          placement: 'SLIDER',
          AND: [
            {
              OR: [{ startsAt: null }, { startsAt: { lte: expect.any(Date) } }],
            },
            {
              OR: [{ endsAt: null }, { endsAt: { gt: expect.any(Date) } }],
            },
          ],
        },
      }),
    );
  });
});
