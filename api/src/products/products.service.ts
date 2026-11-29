import { basename } from 'node:path';
import { unlink } from 'node:fs/promises';
import { PrismaService } from '../prisma/prisma.service.js';
import { FindProductsDto } from './dto/find-products.dto.js';
import { adminProductSelect } from './admin-product.select.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { publicProductSelect } from './public-product.select.js';
import { BadRequestException, Injectable } from '@nestjs/common';
import { UpdateProductImageDto } from './dto/update-product-image.dto.js';
import { ResourceConflictException } from '../common/exceptions/resource-conflict.exception.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { Prisma } from '@prisma/client';
import type { AdminProductsQueryDto } from './dto/admin-products-query.dto.js';
import {
  createPaginatedResult,
  getPaginationArgs,
} from '../common/utils/pagination.util.js';
import { resolvePublicAssetPath } from '../common/utils/public-assets.js';
import {
  normalizeCatalogLocale,
  resolveCatalogText,
  type SupportedLocale,
} from '../common/utils/localized-catalog-text.js';

type PublicProduct = Prisma.ProductGetPayload<{
  select: typeof publicProductSelect;
}>;

function localizePublicProduct(
  product: PublicProduct,
  locale: SupportedLocale,
) {
  const {
    nameKy,
    nameEn,
    descriptionKy,
    descriptionEn,
    category,
    ...publicFields
  } = product;
  const {
    nameKy: categoryNameKy,
    nameEn: categoryNameEn,
    ...categoryFields
  } = category;

  return {
    ...publicFields,
    name:
      resolveCatalogText(
        locale,
        { ru: product.name, ky: nameKy, en: nameEn },
        product.name,
      ) ?? product.name,
    description: resolveCatalogText(
      locale,
      {
        ru: product.description,
        ky: descriptionKy,
        en: descriptionEn,
      },
      product.description,
    ),
    category: {
      ...categoryFields,
      name:
        resolveCatalogText(
          locale,
          {
            ru: category.name,
            ky: categoryNameKy,
            en: categoryNameEn,
          },
          category.name,
        ) ?? category.name,
    },
  };
}

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(filters: FindProductsDto = {}) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 25;
    const skip = (page - 1) * limit;

    return this.prisma.$transaction(
      async (tx) => {
        let categoryId = filters.categoryId;

        if (filters.categorySlug) {
          const category = await tx.category.findUnique({
            where: { slug: filters.categorySlug },
            select: { id: true },
          });

          if (!category) {
            return {
              data: [],
              total: 0,
              page,
              limit,
              totalPages: 0,
            };
          }

          categoryId = category.id;
        }

        const where: Prisma.ProductWhereInput = {
          isActive: true,
          ...(filters.sale !== undefined && { isSale: filters.sale }),
          ...(filters.new !== undefined && { isNew: filters.new }),
          ...(filters.hit !== undefined && { isHit: filters.hit }),
          ...(categoryId && {
            OR: [{ categoryId }, { category: { parentId: categoryId } }],
          }),
        };

        const data = await tx.product.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: publicProductSelect,
        });

        const total = await tx.product.count({ where });

        const locale = normalizeCatalogLocale(filters.locale);

        return {
          data: data.map((product) => localizePublicProduct(product, locale)),
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  async findOne(idOrSlug: string, requestedLocale?: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        isActive: true,
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      select: publicProductSelect,
    });

    if (!product) {
      throw new ResourceNotFoundException('Product', idOrSlug);
    }

    return localizePublicProduct(
      product,
      normalizeCatalogLocale(requestedLocale),
    );
  }

  async findAllAdmin(query: AdminProductsQueryDto) {
    const where: Prisma.ProductWhereInput = {};

    if (query.status !== undefined) {
      where.isActive = query.status === 'active';
    }

    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.product.count({ where });
        const totalPages = Math.ceil(total / query.limit);

        if (query.page > totalPages) {
          return createPaginatedResult([], total, query);
        }

        const data = await tx.product.findMany({
          where,
          ...getPaginationArgs(query),
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: adminProductSelect,
        });

        return createPaginatedResult(data, total, query);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  async findOneAdmin(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: adminProductSelect,
    });

    if (!product) {
      throw new ResourceNotFoundException('Product', id);
    }

    return product;
  }

  async create(dto: CreateProductDto) {
    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
    });

    if (!category) {
      throw new ResourceNotFoundException('Category', dto.categoryId);
    }

    const existingProduct = await this.prisma.product.findUnique({
      where: { slug: dto.slug },
    });

    if (existingProduct) {
      throw new ResourceConflictException('Product', 'slug', dto.slug);
    }

    return this.prisma.product.create({
      data: {
        name: dto.name,
        nameKy: dto.nameKy?.trim() || null,
        nameEn: dto.nameEn?.trim() || null,
        slug: dto.slug,
        description: dto.description,
        descriptionKy: dto.descriptionKy?.trim() || null,
        descriptionEn: dto.descriptionEn?.trim() || null,
        price: dto.price,
        oldPrice: dto.oldPrice,
        wholesalePrice: dto.wholesalePrice,
        currency: dto.currency,
        stock: dto.stock,
        characteristics: dto.characteristics,
        isNew: dto.isNew,
        isHit: dto.isHit,
        isSale: dto.isSale,
        isActive: true,
        category: {
          connect: { id: dto.categoryId },
        },
      },
    });
  }

  async update(id: string, dto: UpdateProductDto) {
    const product = await this.prisma.product.findUnique({
      where: { id },
    });

    if (!product) {
      throw new ResourceNotFoundException('Product', id);
    }

    if (
      product.inventoryManaged &&
      dto.stock !== undefined &&
      dto.stock !== product.stock
    ) {
      throw new BadRequestException(
        'Use warehouse receiving or inventory operations to change managed stock',
      );
    }

    if (dto.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { id: dto.categoryId },
      });

      if (!category) {
        throw new ResourceNotFoundException('Category', dto.categoryId);
      }
    }

    if (dto.slug && dto.slug !== product.slug) {
      const existingProduct = await this.prisma.product.findUnique({
        where: { slug: dto.slug },
      });

      if (existingProduct) {
        throw new ResourceConflictException('Product', 'slug', dto.slug);
      }
    }

    return this.prisma.product.update({
      where: { id },
      data: {
        name: dto.name,
        nameKy:
          dto.nameKy === undefined ? undefined : dto.nameKy?.trim() || null,
        nameEn:
          dto.nameEn === undefined ? undefined : dto.nameEn?.trim() || null,
        slug: dto.slug,
        description: dto.description,
        descriptionKy:
          dto.descriptionKy === undefined
            ? undefined
            : dto.descriptionKy?.trim() || null,
        descriptionEn:
          dto.descriptionEn === undefined
            ? undefined
            : dto.descriptionEn?.trim() || null,
        price: dto.price,
        oldPrice: dto.oldPrice,
        ...(dto.wholesalePrice !== undefined && {
          wholesalePrice: dto.wholesalePrice,
        }),
        currency: dto.currency,
        stock: dto.stock,
        characteristics: dto.characteristics,
        isNew: dto.isNew,
        isHit: dto.isHit,
        isSale: dto.isSale,
        ...(dto.categoryId && {
          category: {
            connect: { id: dto.categoryId },
          },
        }),
      },
    });
  }

  async remove(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
    });

    if (!product) {
      throw new ResourceNotFoundException('Product', id);
    }

    return this.prisma.product.update({
      where: { id },
      data: {
        isActive: false,
      },
    });
  }

  async restore(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: adminProductSelect,
    });

    if (!product) {
      throw new ResourceNotFoundException('Product', id);
    }

    if (product.isActive) {
      return product;
    }

    return this.prisma.product.update({
      where: { id },
      data: { isActive: true },
      select: adminProductSelect,
    });
  }

  async addImage(productId: string, url: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });

    if (!product) {
      throw new ResourceNotFoundException('Product', productId);
    }

    const images = await this.prisma.productImage.findMany({
      where: { productId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });

    const maxSortOrder = images.reduce(
      (max, image) => Math.max(max, image.sortOrder),
      -1,
    );

    const hasMainImage = images.some(
      (image) => image.type === 'IMAGE' && image.isMain,
    );

    return this.prisma.productImage.create({
      data: {
        productId,
        url,
        isMain: !hasMainImage,
        sortOrder: maxSortOrder + 1,
        type: 'IMAGE',
      },
    });
  }

  async updateImage(
    productId: string,
    imageId: string,
    dto: UpdateProductImageDto,
  ) {
    const image = await this.prisma.productImage.findFirst({
      where: {
        id: imageId,
        productId,
      },
    });

    if (!image) {
      throw new ResourceNotFoundException('Product image', imageId);
    }

    if (dto.isMain === true && image.type !== 'IMAGE') {
      throw new BadRequestException(
        'Only product images can be marked as main',
      );
    }

    if (dto.isMain === true) {
      return this.prisma.$transaction(async (db) => {
        await db.productImage.updateMany({
          where: {
            productId,
            isMain: true,
            id: { not: imageId },
          },
          data: { isMain: false },
        });

        return db.productImage.update({
          where: { id: imageId },
          data: {
            alt: dto.alt,
            isMain: true,
            sortOrder: dto.sortOrder,
          },
        });
      });
    }

    if (dto.isMain === false && image.isMain) {
      return this.prisma.$transaction(async (db) => {
        const nextImage = await db.productImage.findFirst({
          where: {
            productId,
            type: 'IMAGE',
            id: { not: imageId },
          },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        });

        if (!nextImage) {
          throw new BadRequestException(
            'A product must have at least one main image',
          );
        }

        const updatedImage = await db.productImage.update({
          where: { id: imageId },
          data: {
            alt: dto.alt,
            isMain: false,
            sortOrder: dto.sortOrder,
          },
        });

        await db.productImage.update({
          where: { id: nextImage.id },
          data: { isMain: true },
        });

        return updatedImage;
      });
    }

    return this.prisma.productImage.update({
      where: { id: imageId },
      data: {
        alt: dto.alt,
        isMain: dto.isMain,
        sortOrder: dto.sortOrder,
      },
    });
  }

  async removeImage(productId: string, imageId: string) {
    const image = await this.prisma.productImage.findFirst({
      where: {
        id: imageId,
        productId,
      },
    });

    if (!image) {
      throw new ResourceNotFoundException('Product image', imageId);
    }

    await this.prisma.$transaction(async (db) => {
      await db.productImage.delete({
        where: { id: imageId },
      });

      if (image.isMain) {
        const nextImage = await db.productImage.findFirst({
          where: {
            productId,
            type: 'IMAGE',
          },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        });

        if (nextImage) {
          await db.productImage.update({
            where: { id: nextImage.id },
            data: { isMain: true },
          });
        }
      }
    });

    await this.removeLocalImageFile(image.url);
  }

  private async removeLocalImageFile(url: string) {
    const uploadsPrefix = '/static/uploads/products/';

    const index = url.indexOf(uploadsPrefix);

    if (index === -1) {
      return;
    }

    const filename = basename(url.slice(index + uploadsPrefix.length));

    if (!filename) {
      return;
    }

    const filePath = resolvePublicAssetPath('uploads', 'products', filename);

    try {
      await unlink(filePath);
    } catch {
      // Файл мог быть удалён ранее.
    }
  }
}
