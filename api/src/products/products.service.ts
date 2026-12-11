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

    const skipIsInvalid = !Number.isSafeInteger(skip) || skip < 0;

    if (skipIsInvalid) {
      if (filters.categorySlug) {
        const category = await this.prisma.category.findUnique({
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
      }

      throw new BadRequestException('Invalid request data');
    }

    const where: Prisma.ProductWhereInput = {
      isActive: true,
      ...(filters.sale !== undefined && { isSale: filters.sale }),
      ...(filters.new !== undefined && { isNew: filters.new }),
      ...(filters.hit !== undefined && { isHit: filters.hit }),
    };

    if (filters.categorySlug) {
      where.OR = [
        {
          category: {
            is: { slug: filters.categorySlug },
          },
        },
        {
          category: {
            is: {
              parent: {
                is: { slug: filters.categorySlug },
              },
            },
          },
        },
      ];
    } else if (filters.categoryId) {
      where.OR = [
        { categoryId: filters.categoryId },
        { category: { parentId: filters.categoryId } },
      ];
    }

    if (filters.search !== undefined) {
      const contains = filters.search.replace(/[\\%_]/g, '\\$&');

      where.AND = {
        OR: [
          { name: { contains, mode: 'insensitive' } },
          { nameKy: { contains, mode: 'insensitive' } },
          { nameEn: { contains, mode: 'insensitive' } },
          { slug: { contains, mode: 'insensitive' } },
        ],
      };
    }

    const [data, total] = await this.prisma.$transaction(
      [
        this.prisma.product.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: publicProductSelect,
        }),
        this.prisma.product.count({ where }),
      ],
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );

    const locale = normalizeCatalogLocale(filters.locale);

    return {
      data: data.map((product) => localizePublicProduct(product, locale)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(idOrSlug: string, requestedLocale?: string) {
    const locale = normalizeCatalogLocale(requestedLocale);

    const productById = await this.prisma.product.findUnique({
      where: { id: idOrSlug },
      select: publicProductSelect,
    });

    if (productById) {
      if (!productById.isActive) {
        throw new ResourceNotFoundException('Product', idOrSlug);
      }

      return localizePublicProduct(productById, locale);
    }

    const productBySlug = await this.prisma.product.findUnique({
      where: { slug: idOrSlug },
      select: publicProductSelect,
    });

    if (!productBySlug || !productBySlug.isActive) {
      throw new ResourceNotFoundException('Product', idOrSlug);
    }

    return localizePublicProduct(productBySlug, locale);
  }

  async findAllAdmin(query: AdminProductsQueryDto) {
    const where: Prisma.ProductWhereInput =
      query.status === undefined ? {} : { isActive: query.status === 'active' };

    const { skip, take } = getPaginationArgs(query);
    const maxPrismaInt = 2_147_483_647;

    if (skip > maxPrismaInt) {
      const total = await this.prisma.product.count({ where });
      const totalPages = Math.ceil(total / query.limit);

      if (query.page > totalPages) {
        return createPaginatedResult([], total, query);
      }
    }

    const [data, total] = await this.prisma.$transaction(
      [
        this.prisma.product.findMany({
          where,
          skip,
          take,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          select: adminProductSelect,
        }),
        this.prisma.product.count({ where }),
      ],
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );

    return createPaginatedResult(data, total, query);
  }

  async findAdminCharacteristics() {
    const products = await this.prisma.product.findMany({
      select: {
        characteristics: true,
      },
    });

    const materials = new Set<string>();
    const assemblyRequiredValues = new Set<boolean>();

    for (const product of products) {
      const characteristics = product.characteristics;

      if (
        characteristics === null ||
        typeof characteristics !== 'object' ||
        Array.isArray(characteristics)
      ) {
        continue;
      }

      const values = characteristics as Prisma.JsonObject;

      const material = values.material;

      if (typeof material === 'string' && material.trim()) {
        materials.add(material.trim());
      }

      const assemblyRequired = values.assemblyRequired;

      if (typeof assemblyRequired === 'boolean') {
        assemblyRequiredValues.add(assemblyRequired);
      }
    }

    return {
      material: [...materials].sort((a, b) => a.localeCompare(b)),
      assemblyRequired: [...assemblyRequiredValues].sort(
        (a, b) => Number(a) - Number(b),
      ),
    };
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

  private async lockProductForImages(
    tx: Prisma.TransactionClient,
    productId: string,
  ): Promise<void> {
    const products = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`
        SELECT "id"
        FROM "Product"
        WHERE "id" = ${productId}
        FOR UPDATE
      `,
    );

    if (products.length === 0) {
      throw new ResourceNotFoundException('Product', productId);
    }
  }

  async addImage(productId: string, url: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockProductForImages(tx, productId);

      const images = await tx.productImage.findMany({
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

      return tx.productImage.create({
        data: {
          productId,
          url,
          isMain: !hasMainImage,
          sortOrder: maxSortOrder + 1,
          type: 'IMAGE',
        },
      });
    });
  }

  async updateImage(
    productId: string,
    imageId: string,
    dto: UpdateProductImageDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockProductForImages(tx, productId);

      const image = await tx.productImage.findFirst({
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
        await tx.productImage.updateMany({
          where: {
            productId,
            isMain: true,
            id: { not: imageId },
          },
          data: { isMain: false },
        });

        return tx.productImage.update({
          where: { id: imageId },
          data: {
            alt: dto.alt,
            isMain: true,
            sortOrder: dto.sortOrder,
          },
        });
      }

      if (dto.isMain === false && image.isMain) {
        const nextImage = await tx.productImage.findFirst({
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

        const updatedImage = await tx.productImage.update({
          where: { id: imageId },
          data: {
            alt: dto.alt,
            isMain: false,
            sortOrder: dto.sortOrder,
          },
        });

        await tx.productImage.update({
          where: { id: nextImage.id },
          data: { isMain: true },
        });

        return updatedImage;
      }

      return tx.productImage.update({
        where: { id: imageId },
        data: {
          alt: dto.alt,
          isMain: dto.isMain,
          sortOrder: dto.sortOrder,
        },
      });
    });
  }

  async removeImage(productId: string, imageId: string) {
    const removedImage = await this.prisma.$transaction(async (tx) => {
      await this.lockProductForImages(tx, productId);

      const image = await tx.productImage.findFirst({
        where: {
          id: imageId,
          productId,
        },
      });

      if (!image) {
        throw new ResourceNotFoundException('Product image', imageId);
      }

      await tx.productImage.delete({
        where: { id: imageId },
      });

      if (image.isMain) {
        const nextImage = await tx.productImage.findFirst({
          where: {
            productId,
            type: 'IMAGE',
          },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        });

        if (nextImage) {
          await tx.productImage.update({
            where: { id: nextImage.id },
            data: { isMain: true },
          });
        }
      }
      return image;
    });

    await this.removeLocalImageFile(removedImage.url);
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
