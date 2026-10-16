import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { ResourceInUseException } from '../common/exceptions/resource-in-use.exception.js';
import { ResourceConflictException } from '../common/exceptions/resource-conflict.exception.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(filters?: {
    sale?: string;
    new?: string;
    hit?: string;
    category?: string;
  }) {
    let categoryIds: string[] | undefined;

    if (filters?.category) {
      const parent = await this.prisma.category.findUnique({
        where: { slug: filters.category },
        select: { id: true },
      });

      if (parent) {
        const children = await this.prisma.category.findMany({
          where: { parentId: parent.id },
          select: { id: true },
        });

        categoryIds = [parent.id, ...children.map((c) => c.id)];
      }
    }

    return this.prisma.product.findMany({
      where: {
        ...(filters?.sale === 'true' && { isSale: true }),
        ...(filters?.new === 'true' && { isNew: true }),
        ...(filters?.hit === 'true' && { isHit: true }),
        ...(categoryIds && { categoryId: { in: categoryIds } }),
      },
      include: {
        category: true,
        images: true,
      },
    });
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        category: true,
        images: true,
      },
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

    const orderItemsCount = await this.prisma.orderItem.count({
      where: { productId: id },
    });

    if (orderItemsCount > 0) {
      throw new ResourceInUseException('Product', 'orders');
    }

    await this.prisma.product.delete({
      where: { id },
    });
  }
}
