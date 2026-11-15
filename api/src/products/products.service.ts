import { basename, join } from 'node:path';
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

        return {
          data,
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

  async findOne(idOrSlug: string) {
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

    return product;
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
        slug: dto.slug,
        description: dto.description,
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
        slug: dto.slug,
        description: dto.description,
        price: dto.price,
        oldPrice: dto.oldPrice,
        wholesalePrice: dto.wholesalePrice,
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
        orderBy: { sortOrder: 'asc' },
      });

      const maxSortOrder = images.reduce(
        (max, image) => Math.max(max, image.sortOrder),
        -1,
      );

      return tx.productImage.create({
        data: {
          productId,
          url,
          isMain: images.length === 0,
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

      if (dto.isMain === false && image.isMain) {
        throw new BadRequestException(
          'Cannot unset the main image without selecting a replacement',
        );
      }

      if (dto.isMain === true) {
        await tx.productImage.updateMany({
          where: {
            productId,
            isMain: true,
            id: { not: imageId },
          },
          data: {
            isMain: false,
          },
        });
      }

      return tx.productImage.update({
        where: { id: imageId },
        data: {
          alt: dto.alt,
          sortOrder: dto.sortOrder,
          ...(dto.isMain !== undefined ? { isMain: dto.isMain } : {}),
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
          where: { productId },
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

    const filePath = join(
      process.cwd(),
      'public',
      'uploads',
      'products',
      filename,
    );

    try {
      await unlink(filePath);
    } catch {
      // Файл мог быть удалён ранее.
    }
  }
}
