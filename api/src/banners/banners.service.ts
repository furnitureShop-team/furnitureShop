import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { CreateBannerDto } from './dto/create-banner.dto.js';
import { UpdateBannerDto } from './dto/update-banner.dto.js';

@Injectable()
export class BannersService {
  constructor(private readonly prisma: PrismaService) {}

  findActive() {
    const now = new Date();

    return this.prisma.banner.findMany({
      where: {
        isActive: true,
        AND: [
          {
            OR: [{ startsAt: null }, { startsAt: { lte: now } }],
          },
          {
            OR: [{ endsAt: null }, { endsAt: { gt: now } }],
          },
        ],
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        image: true,
        alt: true,
        link: true,
        sortOrder: true,
        startsAt: true,
        endsAt: true,
      },
    });
  }

  findAllForAdmin() {
    return this.prisma.banner.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        image: true,
        alt: true,
        link: true,
        isActive: true,
        sortOrder: true,
        startsAt: true,
        endsAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async findOne(id: string) {
    const banner = await this.prisma.banner.findUnique({
      where: { id },
    });

    if (!banner) {
      throw new ResourceNotFoundException('Banner', id);
    }

    return banner;
  }

  async create(dto: CreateBannerDto, uploadedImageUrl?: string) {
    const image = uploadedImageUrl ?? dto.image;

    if (!image) {
      throw new BadRequestException('Banner image is required');
    }

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : null;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;

    this.validateSchedule(startsAt, endsAt);

    return this.prisma.banner.create({
      data: {
        title: dto.title,
        image,
        alt: dto.alt,
        link: dto.link,
        isActive: dto.isActive,
        sortOrder: dto.sortOrder,
        startsAt,
        endsAt,
      },
    });
  }

  async update(id: string, dto: UpdateBannerDto) {
    const banner = await this.findOne(id);

    const startsAt =
      dto.startsAt === undefined
        ? banner.startsAt
        : dto.startsAt
          ? new Date(dto.startsAt)
          : null;

    const endsAt =
      dto.endsAt === undefined
        ? banner.endsAt
        : dto.endsAt
          ? new Date(dto.endsAt)
          : null;

    this.validateSchedule(startsAt, endsAt);

    return this.prisma.banner.update({
      where: { id },
      data: {
        title: dto.title,
        alt: dto.alt,
        link: dto.link,
        isActive: dto.isActive,
        sortOrder: dto.sortOrder,
        startsAt:
          dto.startsAt === undefined
            ? undefined
            : dto.startsAt
              ? new Date(dto.startsAt)
              : null,
        endsAt:
          dto.endsAt === undefined
            ? undefined
            : dto.endsAt
              ? new Date(dto.endsAt)
              : null,
      },
    });
  }

  async updateImage(id: string, image: string) {
    await this.findOne(id);

    return this.prisma.banner.update({
      where: { id },
      data: {
        image,
      },
    });
  }

  async remove(id: string) {
    await this.findOne(id);

    await this.prisma.banner.delete({
      where: { id },
    });
  }

  private validateSchedule(startsAt: Date | null, endsAt: Date | null): void {
    if (startsAt && endsAt && endsAt <= startsAt) {
      throw new BadRequestException('endsAt must be later than startsAt');
    }
  }
}
