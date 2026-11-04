import { BadRequestException } from '@nestjs/common';
import { describe, beforeEach, expect, it, vi } from 'vitest';
import { BannersService } from './banners.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

describe('BannersService', () => {
  let service: BannersService;

  const prismaMock = {
    banner: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();

    service = new BannersService(prismaMock as unknown as PrismaService);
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

  it('returns all banners for admin without active filter', async () => {
    prismaMock.banner.findMany.mockResolvedValue([]);

    await service.findAllForAdmin();

    expect(prismaMock.banner.findMany).toHaveBeenCalledWith(
      expect.not.objectContaining({
        where: expect.anything(),
      }),
    );
  });

  it('filters public banners by active state and schedule', async () => {
    prismaMock.banner.findMany.mockResolvedValue([]);

    await service.findActive();

    expect(prismaMock.banner.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: true,
          AND: expect.any(Array),
        }),
      }),
    );
  });
});
