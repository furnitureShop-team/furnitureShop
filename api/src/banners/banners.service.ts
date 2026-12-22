import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { CreateBannerDto } from './dto/create-banner.dto.js';
import { UpdateBannerDto } from './dto/update-banner.dto.js';
import {
  deleteStoredBannerImage,
  getManagedBannerFileKey,
  getBannerImageReferenceKey,
  assertStoredBannerImageExists,
} from './banner-image-storage.js';
import { assertApprovedBannerImageUrl } from './banner-image-policy.js';
import { BannerPlacement, Prisma } from '@prisma/client';
import {
  localizeBanner,
  publicBannerSelect,
  type LocalizedBanner,
} from './banner-localization.js';
import type { SupportedLocale } from '../common/utils/localized-catalog-text.js';
import { BANNER_TRANSLATION_FIELDS } from './dto/banner-text.decorator.js';

type BannerTextFields = Partial<
  Record<(typeof BANNER_TRANSLATION_FIELDS)[number], string | null>
>;

function pickBannerTexts(dto: BannerTextFields): BannerTextFields {
  const result: BannerTextFields = {};
  for (const field of BANNER_TRANSLATION_FIELDS) {
    if (dto[field] !== undefined) result[field] = dto[field];
  }
  return result;
}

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

  /** Active, scheduled slider banners with texts in the requested language. */
  async findActive(locale: SupportedLocale = 'ru'): Promise<LocalizedBanner[]> {
    const banners = await this.findScheduled(BannerPlacement.SLIDER);
    return banners.map((banner) => localizeBanner(banner, locale));
  }

  /**
   * The hero shown now: the first active scheduled HERO banner (by sortOrder,
   * then newest). null means the storefront keeps its built-in hero block.
   */
  async findHero(
    locale: SupportedLocale = 'ru',
  ): Promise<LocalizedBanner | null> {
    const [hero] = await this.findScheduled(BannerPlacement.HERO, 1);
    return hero ? localizeBanner(hero, locale) : null;
  }

  private findScheduled(placement: BannerPlacement, take?: number) {
    const now = new Date();

    return this.prisma.banner.findMany({
      where: {
        isActive: true,
        placement,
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
      take,
      select: publicBannerSelect,
    });
  }

  findAllForAdmin() {
    return this.prisma.banner.findMany({
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      select: {
        ...publicBannerSelect,
        isActive: true,
        sortOrder: true,
        startsAt: true,
        endsAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async findOne(id: string, db: Prisma.TransactionClient = this.prisma) {
    const banner = await db.banner.findUnique({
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

    return this.withImageLock(async (db) => {
      await this.assertImageAvailable(db, image);
      return db.banner.create({
        data: {
          placement: dto.placement,
          title: dto.title,
          ...pickBannerTexts(dto),
          image,
          alt: dto.alt,
          link: dto.link,
          isActive: dto.isActive,
          sortOrder: dto.sortOrder,
          startsAt,
          endsAt,
        },
      });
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
    const { updatedBanner, oldImage } = await this.withImageLock(async (db) => {
      const banner = await this.findOne(id, db);

      if (dto.image === null) {
        throw new BadRequestException('Banner image URL cannot be null');
      }

      const newImage = uploadedImageUrl ?? dto.image;

      if (newImage !== undefined && newImage !== banner.image) {
        assertApprovedBannerImageUrl(newImage);
        await this.assertImageAvailable(db, newImage);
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

      const updatedBanner = await db.banner
        .update({
          where: { id },
          data: {
            placement: dto.placement,
            title: dto.title,
            ...pickBannerTexts(dto),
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
      return {
        updatedBanner,
        oldImage:
          newImage !== undefined && newImage !== banner.image
            ? banner.image
            : undefined,
      };
    });

    await this.removeUnusedImage(oldImage, requestOrigin);

    return updatedBanner;
  }

  async updateImage(id: string, image: string, requestOrigin?: string) {
    const { updatedBanner, oldImage } = await this.withImageLock(async (db) => {
      const banner = await this.findOne(id, db);

      if (image !== banner.image) {
        assertApprovedBannerImageUrl(image);
        await this.assertImageAvailable(db, image);
      }

      const updatedBanner = await db.banner.update({
        where: { id },
        data: {
          image,
        },
      });

      return {
        updatedBanner,
        oldImage: banner.image !== image ? banner.image : undefined,
      };
    });

    await this.removeUnusedImage(oldImage, requestOrigin);

    return updatedBanner;
  }

  async remove(id: string, requestOrigin?: string) {
    const oldImage = await this.withImageLock(async (db) => {
      const banner = await this.findOne(id, db);

      await db.banner.delete({
        where: { id },
      });

      return banner.image;
    });

    await this.removeUnusedImage(oldImage, requestOrigin);
  }

  private withImageLock<T>(
    work: (db: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (db) => {
        // All API instances serialize reference writes and deletion intent.
        await db.$executeRaw`SELECT pg_advisory_xact_lock(171, 1)`;
        return work(db);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  private async assertImageAvailable(
    db: Prisma.TransactionClient,
    image: string,
  ) {
    const fileKey = getManagedBannerFileKey(image);
    if (fileKey) {
      const deletion = await db.bannerImageDeletion.findUnique({
        where: { fileKey },
      });
      if (deletion) {
        throw new BadRequestException(
          'Banner image is being removed; upload it again',
        );
      }
    }
    await assertStoredBannerImageExists(image);
  }

  private async removeUnusedImage(
    oldImage: string | null | undefined,
    requestOrigin?: string,
  ): Promise<void> {
    if (!oldImage) {
      return;
    }

    try {
      // Commit an irreversible deletion intent while holding the same lock as
      // writers. No filesystem work may start before that commit succeeds.
      const shouldDelete = await this.withImageLock(async (db) => {
        const references = await db.banner.count({
          where: {
            image: oldImage,
          },
        });

        if (references !== 0) return;

        const filename = getManagedBannerFileKey(oldImage);

        if (!filename) return;

        const remainingImages = await db.banner.findMany({
          select: { image: true },
        });

        const isShared = remainingImages.some(
          (banner) => getBannerImageReferenceKey(banner.image) === filename,
        );

        if (isShared) return false;

        await db.bannerImageDeletion.upsert({
          where: { fileKey: filename },
          create: { fileKey: filename },
          update: {},
        });
        return true;
      });

      // A slow unlink can outlive any transaction timeout. The committed marker
      // prevents all API instances from saving this filename while it runs.
      if (shouldDelete) await deleteStoredBannerImage(oldImage, requestOrigin);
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
