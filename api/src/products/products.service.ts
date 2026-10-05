import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.product.findMany({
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
      throw new NotFoundException(
        `Product id "${id}" not found`,
      );
    }

    return product;
  }

  async create(dto: CreateProductDto) {
    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
    });

    if (!category) {
      throw new NotFoundException(
        `Category id "${dto.categoryId}" not found`,
      );
    }

    const existingProduct = await this.prisma.product.findUnique({
      where: { slug: dto.slug },
    });

    if (existingProduct) {
      throw new ConflictException(
        `Product slug "${dto.slug}" already exists`,
      );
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
      throw new NotFoundException(
        `Product with id "${id}" not found`,
      );
    }

    if (dto.categoryId) {
      const category = await this.prisma.category.findUnique({
        where: { id: dto.categoryId },
      });

      if (!category) {
        throw new NotFoundException(
          `Category with id "${dto.categoryId}" not found`,
        );
      }
    }

    if (dto.slug && dto.slug !== product.slug) {
      const existingProduct = await this.prisma.product.findUnique({
        where: { slug: dto.slug },
      });

      if (existingProduct) {
        throw new ConflictException(
          `Product with slug "${dto.slug}" already exists`,
        );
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
      throw new NotFoundException(
        `Product with id "${id}" not found`,
      );
    }

    const orderItemsCount = await this.prisma.orderItem.count({
      where: { productId: id },
    });

    if (orderItemsCount > 0) {
      throw new ConflictException(
        `Product with id "${id}" cannot be deleted because it is used in orders`,
      );
    }

    await this.prisma.product.delete({
      where: { id },
    });
  }
}