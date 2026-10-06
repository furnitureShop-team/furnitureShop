import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.category.findMany({
      include: {
        parent: true,
        children: true,
      },
    });
  }

  async findOne(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: {
        parent: true,
        children: true,
      },
    });

    if (!category) {
      throw new NotFoundException(`Category id "${id}" not found`);
    }

    return category;
  }

  async create(dto: CreateCategoryDto) {
    if (dto.parentId) {
      const parent = await this.prisma.category.findUnique({
        where: { id: dto.parentId },
      });

      if (!parent) {
        throw new NotFoundException(
          `Parent category id "${dto.parentId}" not found`,
        );
      }
    }

    const existingCategory = await this.prisma.category.findUnique({
      where: { slug: dto.slug },
    });

    if (existingCategory) {
      throw new ConflictException(`Category slug "${dto.slug}" already exists`);
    }

    return this.prisma.category.create({
      data: {
        name: dto.name,
        slug: dto.slug,
        image: dto.image,
        segment: dto.segment,
        ...(dto.parentId && {
          parent: {
            connect: { id: dto.parentId },
          },
        }),
      },
    });
  }

  async update(id: string, dto: UpdateCategoryDto) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });

    if (!category) {
      throw new NotFoundException(`Category id "${id}" not found`);
    }

    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new ConflictException('Category cannot be its own parent');
      }

      const parent = await this.prisma.category.findUnique({
        where: { id: dto.parentId },
      });

      if (!parent) {
        throw new NotFoundException(
          `Parent category id "${dto.parentId}" not found`,
        );
      }
    }

    if (dto.slug && dto.slug !== category.slug) {
      const existingCategory = await this.prisma.category.findUnique({
        where: { slug: dto.slug },
      });

      if (existingCategory) {
        throw new ConflictException(
          `Category slug "${dto.slug}" already exists`,
        );
      }
    }

    return this.prisma.category.update({
      where: { id },
      data: {
        name: dto.name,
        slug: dto.slug,
        image: dto.image,
        segment: dto.segment,
        ...(dto.parentId && {
          parent: {
            connect: { id: dto.parentId },
          },
        }),
      },
    });
  }

  async remove(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });

    if (!category) {
      throw new NotFoundException(`Category id "${id}" not found`);
    }

    const childrenCount = await this.prisma.category.count({
      where: { parentId: id },
    });

    if (childrenCount > 0) {
      throw new ConflictException(
        `Category id "${id}" cannot be deleted because it has subcategories`,
      );
    }

    const productsCount = await this.prisma.product.count({
      where: { categoryId: id },
    });

    if (productsCount > 0) {
      throw new ConflictException(
        `Category id "${id}" cannot be deleted because it contains products`,
      );
    }

    await this.prisma.category.delete({
      where: { id },
    });
  }
}
