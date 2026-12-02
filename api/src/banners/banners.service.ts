import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { CreateBannerDto } from './dto/create-banner.dto.js';
import { UpdateBannerDto } from './dto/update-banner.dto.js';
import {
  deleteStoredBannerImage,
  getManagedBannerFilename,
} from './banner-image-storage.js';
import { assertApprovedBannerImageUrl } from './banner-image-policy.js';
import { Prisma } from '@prisma/client';

function isBannerPeriodConstraintError(error: unknown): boolean {
  const isKnownConstraintError =
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2004';

  const isUnknownPrismaError =
    error instanceof Prisma.PrismaClientUnknownRequestError;

  if (!isKnownConstraintError && !isUnknownPrismaError) {
    return false;
  }

  const messages: unknown[] = [error.message];

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    messages.push(error.meta?.database_error, error.meta?.constraint);
  }

  return messages.some(
    (value) =>
      typeof value === 'string' && value.includes('Banner_period_valid'),
  );
}

@Injectable()
export class BannersService {
  private readonly logger = new Logger(BannersService.name);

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

    assertApprovedBannerImageUrl(image);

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

  async update(
    id: string,
    dto: UpdateBannerDto,
    uploadedImageUrl?: string,
    requestOrigin?: string,
  ) {
    if (uploadedImageUrl !== undefined && dto.image !== undefined) {
      throw new BadRequestException(
        'Provide either an image URL or an image file, not both',
      );
    }
    const banner = await this.findOne(id);

    if (dto.image === null) {
      throw new BadRequestException('Banner image URL cannot be null');
    }

    const newImage = uploadedImageUrl ?? dto.image;

    if (newImage !== undefined && newImage !== banner.image) {
      assertApprovedBannerImageUrl(newImage);
    }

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

    const updatedBanner = await this.prisma.banner
      .update({
        where: { id },
        data: {
          title: dto.title,
          image: uploadedImageUrl ?? dto.image,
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
      })
      .catch((error: unknown) => {
        if (isBannerPeriodConstraintError(error)) {
          throw new BadRequestException('endsAt must be later than startsAt');
        }

        throw error;
      });
    if (newImage !== undefined && newImage !== banner.image) {
      await this.removeUnusedImage(banner.image, requestOrigin);
    }

    return updatedBanner;
  }

  async updateImage(id: string, image: string, requestOrigin?: string) {
    const banner = await this.findOne(id);

    if (image !== banner.image) {
      assertApprovedBannerImageUrl(image);
    }

    const updatedBanner = await this.prisma.banner.update({
      where: { id },
      data: {
        image,
      },
    });

    if (banner.image !== image) {
      await this.removeUnusedImage(banner.image, requestOrigin);
    }

    return updatedBanner;
  }

  async remove(id: string, requestOrigin?: string) {
    const banner = await this.findOne(id);

    await this.prisma.banner.delete({
      where: { id },
    });

    await this.removeUnusedImage(banner.image, requestOrigin);
  }

  private async removeUnusedImage(
    oldImage: string | null | undefined,
    requestOrigin?: string,
  ): Promise<void> {
    if (!oldImage) {
      return;
    }

    try {
      const references = await this.prisma.banner.count({
        where: {
          image: oldImage,
        },
      });

      if (references !== 0) return;

      const filename = getManagedBannerFilename(oldImage);

      if (!filename) return;

      const remainingImages = await this.prisma.banner.findMany({
        select: { image: true },
      });

      const isShared = remainingImages.some(
        (banner) => getManagedBannerFilename(banner.image) === filename,
      );

      if (!isShared) {
        await deleteStoredBannerImage(oldImage, requestOrigin);
      }
    } catch (error) {
      this.logger.warn(
        `Failed to clean up banner image: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private validateSchedule(startsAt: Date | null, endsAt: Date | null): void {
    if (startsAt && endsAt && endsAt <= startsAt) {
      throw new BadRequestException('endsAt must be later than startsAt');
    }
  }
}
