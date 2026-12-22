import { BadRequestException } from '@nestjs/common';
import { describe, beforeEach, afterEach, expect, it, vi } from 'vitest';
import { BannersService } from './banners.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '@prisma/client';

const { deleteStoredBannerImageMock } = vi.hoisted(() => ({
  deleteStoredBannerImageMock: vi.fn(),
}));

vi.mock('./banner-image-storage.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./banner-image-storage.js')>()),
  deleteStoredBannerImage: deleteStoredBannerImageMock,
}));

describe('BannersService', () => {
  let service: BannersService;

  const prismaMock = {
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

  beforeEach(() => {
    vi.resetAllMocks();
    prismaMock.$transaction.mockImplementation((work) => work(prismaMock));
    prismaMock.$executeRaw.mockResolvedValue(0);
    prismaMock.bannerImageDeletion.findUnique.mockResolvedValue(null);
    prismaMock.bannerImageDeletion.upsert.mockResolvedValue({});
    vi.stubEnv('PUBLIC_API_URL', 'http://localhost:3001');
    prismaMock.banner.findMany.mockResolvedValue([]);
    prismaMock.banner.count.mockResolvedValue(0);
    deleteStoredBannerImageMock.mockResolvedValue(undefined);

    service = new BannersService(prismaMock as unknown as PrismaService);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('creates banner without schedule dates', async () => {
    prismaMock.banner.create.mockResolvedValue({
      id: 'banner-1',
    });

    const imageUrl = 'http://localhost:3001/static/uploads/banners/banner.webp';

    await service.create(
      {
        title: 'Banner',
      },
      imageUrl,
    );

    expect(prismaMock.banner.create).toHaveBeenCalledWith({
      data: {
        placement: undefined,
        title: 'Banner',
        image: imageUrl,
        alt: undefined,
        link: undefined,
        isActive: undefined,
        sortOrder: undefined,
        startsAt: null,
        endsAt: null,
      },
    });
  });

  it('creates banner with valid schedule', async () => {
    prismaMock.banner.create.mockResolvedValue({
      id: 'banner-1',
    });

    const imageUrl = 'http://localhost:3001/static/uploads/banners/banner.webp';

    await service.create(
      {
        title: 'Banner',
        startsAt: '2026-11-01T00:00:00.000Z',
        endsAt: '2026-11-10T00:00:00.000Z',
      },
      imageUrl,
    );

    expect(prismaMock.banner.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        image: imageUrl,
        startsAt: new Date('2026-11-01T00:00:00.000Z'),
        endsAt: new Date('2026-11-10T00:00:00.000Z'),
      }),
    });
  });

  it('throws 400 when endsAt is earlier than startsAt', async () => {
    await expect(
      service.create(
        {
          title: 'Banner',
          startsAt: '2026-11-10T00:00:00.000Z',
          endsAt: '2026-11-01T00:00:00.000Z',
        },
        'http://localhost:3001/static/uploads/banners/banner.webp',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('throws 400 when startsAt and endsAt are equal', async () => {
    const date = '2026-11-10T00:00:00.000Z';

    prismaMock.banner.create.mockClear();

    await expect(
      service.create(
        {
          title: 'Banner',
          startsAt: date,
          endsAt: date,
        },
        'http://localhost:3001/static/uploads/banners/banner.webp',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prismaMock.banner.create).not.toHaveBeenCalled();
  });

  it('returns 400 when database rejects a concurrent schedule update', async () => {
    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      image: 'https://example.com/banner.webp',
      startsAt: new Date('2026-11-10T00:00:00.000Z'),
      endsAt: new Date('2026-11-30T00:00:00.000Z'),
    });

    prismaMock.banner.update.mockRejectedValue(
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

    await expect(
      service.update('banner-1', {
        endsAt: '2026-11-15T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prismaMock.banner.update).toHaveBeenCalledOnce();
  });

  it('validates update using existing banner dates', async () => {
    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      title: 'Banner',
      image: '/banner.webp',
      alt: null,
      link: null,
      isActive: true,
      sortOrder: 0,
      startsAt: new Date('2026-11-01T00:00:00.000Z'),
      endsAt: new Date('2026-11-20T00:00:00.000Z'),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.update('banner-1', {
        startsAt: '2026-12-01T00:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prismaMock.banner.update).not.toHaveBeenCalled();
  });

  it('updates banner image using an HTTP URL', async () => {
    const imageUrl = 'http://localhost:3001/static/demo/banner2.webp';

    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      startsAt: null,
      endsAt: null,
    });

    prismaMock.banner.update.mockResolvedValue({
      id: 'banner-1',
      image: imageUrl,
    });

    await service.update('banner-1', {
      image: imageUrl,
    });

    expect(prismaMock.banner.update).toHaveBeenCalledWith({
      where: { id: 'banner-1' },
      data: expect.objectContaining({
        image: imageUrl,
      }),
    });
  });

  it('updates schedule and uploaded image in one database operation', async () => {
    const startsAt = '2026-11-10T00:00:00.000Z';
    const endsAt = '2026-11-20T00:00:00.000Z';

    const uploadedImageUrl =
      'http://localhost:3001/static/uploads/banners/new-banner.webp';

    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      startsAt: null,
      endsAt: null,
    });

    prismaMock.banner.update.mockResolvedValue({
      id: 'banner-1',
      image: uploadedImageUrl,
    });

    await service.update(
      'banner-1',
      {
        startsAt,
        endsAt,
      },
      uploadedImageUrl,
    );

    expect(prismaMock.banner.update).toHaveBeenCalledTimes(1);

    expect(prismaMock.banner.update).toHaveBeenCalledWith({
      where: { id: 'banner-1' },
      data: expect.objectContaining({
        image: uploadedImageUrl,
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
      }),
    });
  });

  it('returns all banners for admin without active filter', async () => {
    prismaMock.banner.findMany.mockResolvedValue([]);

    await service.findAllForAdmin();

    expect(prismaMock.banner.findMany).toHaveBeenCalledWith(
      expect.not.objectContaining({
        where: expect.anything(),
      }),
    );
  });

  it('removes old image only after successful update', async () => {
    const oldImage =
      'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';
    const newImage = 'http://localhost:3001/static/demo/banner2.webp';

    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      image: oldImage,
      startsAt: null,
      endsAt: null,
    });

    prismaMock.banner.update.mockResolvedValue({
      id: 'banner-1',
      image: newImage,
    });

    await service.update(
      'banner-1',
      {
        image: newImage,
      },
      undefined,
      'http://localhost:3001',
    );

    expect(prismaMock.banner.update).toHaveBeenCalledOnce();
    expect(prismaMock.banner.count).toHaveBeenCalledWith({
      where: { image: oldImage },
    });
    expect(deleteStoredBannerImageMock).toHaveBeenCalledWith(
      oldImage,
      'http://localhost:3001',
    );

    expect(prismaMock.banner.update.mock.invocationCallOrder[0]).toBeLessThan(
      deleteStoredBannerImageMock.mock.invocationCallOrder[0],
    );
  });

  it('preserves images referenced by another banner', async () => {
    const oldImage =
      'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';

    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      image: oldImage,
    });

    prismaMock.banner.delete.mockResolvedValue({
      id: 'banner-1',
    });

    prismaMock.banner.count.mockResolvedValue(1);

    await service.remove('banner-1', 'http://localhost:3001');

    expect(prismaMock.banner.delete).toHaveBeenCalledOnce();
    expect(prismaMock.banner.count).toHaveBeenCalledWith({
      where: { image: oldImage },
    });
    expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
  });

  it('preserves old image when database update fails', async () => {
    const oldImage =
      'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';

    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      image: oldImage,
      startsAt: null,
      endsAt: null,
    });

    prismaMock.banner.update.mockRejectedValue(new Error('Database error'));

    await expect(
      service.update('banner-1', {
        image: 'http://localhost:3001/static/demo/banner2.webp',
      }),
    ).rejects.toThrow('Database error');

    expect(prismaMock.banner.count).not.toHaveBeenCalled();
    expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
  });

  it('filters public banners by active state and schedule', async () => {
    vi.useFakeTimers();

    const now = new Date('2026-11-05T12:00:00.000Z');

    vi.setSystemTime(now);

    try {
      prismaMock.banner.findMany.mockResolvedValue([]);

      await service.findActive();

      expect(prismaMock.banner.findMany).toHaveBeenCalledTimes(1);

      expect(prismaMock.banner.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            isActive: true,
            placement: 'SLIDER',
            AND: [
              {
                OR: [{ startsAt: null }, { startsAt: { lte: now } }],
              },
              {
                OR: [{ endsAt: null }, { endsAt: { gt: now } }],
              },
            ],
          },
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  const storedBanner = {
    id: 'banner-1',
    placement: 'SLIDER',
    title: 'Диваны',
    titleKy: 'Дивандар',
    titleEn: null,
    subtitle: 'Скидки',
    subtitleKy: '   ',
    subtitleEn: 'Sale',
    buttonText: null,
    buttonTextKy: null,
    buttonTextEn: null,
    image: 'http://localhost:3001/static/uploads/banners/a.webp',
    alt: 'Фото',
    altKy: null,
    altEn: 'Photo',
    link: '/catalog',
    sortOrder: 0,
    startsAt: null,
    endsAt: null,
  };

  it('returns public banner texts in the requested language with Russian fallback', async () => {
    prismaMock.banner.findMany.mockResolvedValue([storedBanner]);

    const [ky] = await service.findActive('ky');
    expect(ky).toMatchObject({
      title: 'Дивандар',
      subtitle: 'Скидки', // blank translation falls back to Russian
      alt: 'Фото',
      buttonText: null,
    });
    expect(ky).not.toHaveProperty('titleKy');

    const [en] = await service.findActive('en');
    expect(en).toMatchObject({
      title: 'Диваны',
      subtitle: 'Sale',
      alt: 'Photo',
    });
  });

  it('returns the first scheduled hero banner or null', async () => {
    prismaMock.banner.findMany.mockResolvedValueOnce([
      { ...storedBanner, placement: 'HERO', buttonText: 'Каталог' },
    ]);
    await expect(service.findHero('en')).resolves.toMatchObject({
      placement: 'HERO',
      buttonText: 'Каталог',
    });
    expect(prismaMock.banner.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        take: 1,
        where: expect.objectContaining({ isActive: true, placement: 'HERO' }),
      }),
    );

    prismaMock.banner.findMany.mockResolvedValueOnce([]);
    await expect(service.findHero('ru')).resolves.toBeNull();
  });

  it('stores placement and optional translations on create', async () => {
    prismaMock.banner.create.mockResolvedValue({ id: 'banner-1' });
    const imageUrl = 'http://localhost:3001/static/uploads/banners/banner.webp';

    await service.create(
      {
        placement: 'HERO',
        title: 'Уют',
        titleEn: 'Comfort',
        subtitle: null,
        buttonText: 'В каталог',
      },
      imageUrl,
    );

    expect(prismaMock.banner.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        placement: 'HERO',
        title: 'Уют',
        titleEn: 'Comfort',
        subtitle: null,
        buttonText: 'В каталог',
      }),
    });
    const { data } = prismaMock.banner.create.mock.calls[0][0];
    expect(data).not.toHaveProperty('titleKy');
  });

  it('rejects an external URL for a new banner', async () => {
    await expect(
      service.create({
        title: 'New banner',
        image: 'https://external.example/banner.webp',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaMock.banner.create).not.toHaveBeenCalled();
  });

  it.each([undefined, 'https://legacy.example/banner.webp'])(
    'preserves a legacy image when the update image is %s',
    async (image) => {
      const oldImage = 'https://legacy.example/banner.webp';
      prismaMock.banner.findUnique.mockResolvedValue({
        id: 'legacy-banner',
        image: oldImage,
        startsAt: null,
        endsAt: null,
      });
      prismaMock.banner.update.mockResolvedValue({
        id: 'legacy-banner',
        image: oldImage,
      });

      await expect(
        service.update('legacy-banner', {
          title: 'Changed title',
          image,
        }),
      ).resolves.toMatchObject({ image: oldImage });
      expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
    },
  );

  it('rejects replacing an image with an external URL through PATCH', async () => {
    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      image: 'http://localhost:3001/static/demo/banner.webp',
      startsAt: null,
      endsAt: null,
    });
    await expect(
      service.update('banner-1', {
        image: 'https://external.example/banner.webp',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaMock.banner.update).not.toHaveBeenCalled();
    expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
  });

  it('rejects an external URL through updateImage', async () => {
    prismaMock.banner.findUnique.mockResolvedValue({
      id: 'banner-1',
      image: 'http://localhost:3001/static/demo/banner.webp',
    });
    await expect(
      service.updateImage('banner-1', 'https://external.example/banner.webp'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prismaMock.banner.update).not.toHaveBeenCalled();
  });

  it('preserves the same legacy URL through updateImage', async () => {
    const image = 'https://legacy.example/banner.webp';
    prismaMock.banner.findUnique.mockResolvedValue({ id: 'banner-1', image });
    prismaMock.banner.update.mockResolvedValue({ id: 'banner-1', image });
    await expect(service.updateImage('banner-1', image)).resolves.toMatchObject(
      { image },
    );
    expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
  });

  it.each(['?version=1', '#preview'])(
    'preserves a managed file referenced with %s',
    async (suffix) => {
      const image =
        'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';
      prismaMock.banner.findUnique.mockResolvedValue({
        id: 'banner-1',
        image,
        startsAt: null,
        endsAt: null,
      });
      prismaMock.banner.update.mockResolvedValue({ id: 'banner-1' });
      prismaMock.banner.findMany.mockResolvedValue([{ image: image + suffix }]);

      await service.update('banner-1', {
        image: 'http://localhost:3001/static/demo/banner2.webp',
      });

      expect(prismaMock.banner.findMany).toHaveBeenCalledWith({
        select: { image: true },
      });
      expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
    },
  );

  it('preserves a managed file referenced with an encoded filename', async () => {
    const image =
      'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';
    prismaMock.banner.findUnique.mockResolvedValue({ id: 'banner-1', image });
    prismaMock.banner.delete.mockResolvedValue({ id: 'banner-1' });
    prismaMock.banner.findMany.mockResolvedValue([
      { image: image.replace('/12345678-', '/%312345678-') },
    ]);
    await service.remove('banner-1');
    expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
  });

  it.each([
    'http://localhost:3001/static/demo/banner.webp',
    'https://external.example/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp',
    'http://localhost:3001/static/uploads/products/12345678-1234-1234-1234-123456789abc.webp',
  ])('does not delete unmanaged files: %s', async (image) => {
    prismaMock.banner.findUnique.mockResolvedValue({ id: 'banner-1', image });
    prismaMock.banner.delete.mockResolvedValue({ id: 'banner-1' });
    await service.remove('banner-1');
    expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
  });

  it('removes the last reference to a managed banner file', async () => {
    const image =
      'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';
    prismaMock.banner.findUnique.mockResolvedValue({ id: 'banner-1', image });
    prismaMock.banner.delete.mockResolvedValue({ id: 'banner-1' });
    await service.remove('banner-1');
    expect(deleteStoredBannerImageMock).toHaveBeenCalledWith(image, undefined);
  });

  it('does not unlink when committing deletion intent fails', async () => {
    const image =
      'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';
    prismaMock.banner.findUnique.mockResolvedValue({ id: 'banner-1', image });
    prismaMock.$transaction
      .mockImplementationOnce((work) => work(prismaMock))
      .mockImplementationOnce(async (work) => {
        await work(prismaMock);
        throw new Error('Deletion transaction timed out before commit');
      });

    await service.remove('banner-1');

    expect(prismaMock.bannerImageDeletion.upsert).toHaveBeenCalledOnce();
    expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
  });

  it.each(['create', 'update', 'updateImage'] as const)(
    'rejects %s for a file with committed deletion intent',
    async (operation) => {
      const image =
        'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';
      prismaMock.banner.findUnique.mockResolvedValue({
        id: 'banner-1',
        image: 'http://localhost:3001/static/demo/banner.webp',
      });
      prismaMock.bannerImageDeletion.findUnique.mockResolvedValue({
        fileKey: '12345678-1234-1234-1234-123456789abc.webp',
      });

      const action =
        operation === 'create'
          ? service.create({ title: 'New banner', image })
          : operation === 'update'
            ? service.update('banner-1', { image })
            : service.updateImage('banner-1', image);
      await expect(action).rejects.toThrow('being removed');
      expect(prismaMock.banner.create).not.toHaveBeenCalled();
      expect(prismaMock.banner.update).not.toHaveBeenCalled();
    },
  );

  it('preserves a file referenced through a legacy HTTPS origin', async () => {
    const image =
      'http://localhost:3001/static/uploads/banners/12345678-1234-1234-1234-123456789abc.webp';
    prismaMock.banner.findUnique.mockResolvedValue({ id: 'banner-1', image });
    prismaMock.banner.findMany.mockResolvedValue([
      {
        image: image.replace('http://localhost:3001', 'https://legacy.example'),
      },
    ]);

    await service.remove('banner-1');

    expect(prismaMock.bannerImageDeletion.upsert).not.toHaveBeenCalled();
    expect(deleteStoredBannerImageMock).not.toHaveBeenCalled();
  });
});
