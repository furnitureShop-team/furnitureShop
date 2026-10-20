import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { FindProductsDto } from './dto/find-products.dto.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { ResourceConflictException } from '../common/exceptions/resource-conflict.exception.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { publicProductSelect } from './public-product.select.js';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(filters: FindProductsDto = {}) {
    let categoryId = filters.categoryId;

    if (filters.categorySlug) {
      const category = await this.prisma.category.findUnique({
        where: { slug: filters.categorySlug },
        select: { id: true }
      });

      if (category) {
        categoryId = category.id;
      } else {
        return [];
      }
    }

    return this.prisma.product.findMany({
      where: {
        isActive: true,
        ...(filters.sale !== undefined && { isSale: filters.sale === 'true' }),
        ...(filters.new !== undefined && { isNew: filters.new === 'true' }),
        ...(filters.hit !== undefined && { isHit: filters.hit === 'true' }),
        ...(categoryId && {
          OR: [
            { categoryId: categoryId },
            { category: { parentId: categoryId } },
          ],
        }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: publicProductSelect,
    });
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findFirst({
      where: {
        id,
        isActive: true,
      },
      select: publicProductSelect,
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

    // Мягкое удаление: переводим в неактивный статус без удаления записей из БД
    return this.prisma.product.update({
      where: { id },
      data: {
        isActive: false,
      },
    });
  }
}
