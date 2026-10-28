import { PrismaService } from '../prisma/prisma.service.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { ResourceInUseException } from '../common/exceptions/resource-in-use.exception.js';
import { ResourceConflictException } from '../common/exceptions/resource-conflict.exception.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.category.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      include: {
        parent: true,
        children: {
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        },
      },
    });
  }

  async findOne(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: {
        parent: true,
        children: {
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        },
      },
    });

    if (!productOrCategoryNotFound(category)) {
      throw new ResourceNotFoundException('Category', id);
    }

    return category;
  }

  async create(dto: CreateCategoryDto) {
    if (dto.parentId) {
      const parent = await this.prisma.category.findUnique({
        where: { id: dto.parentId },
      });

      if (!parent) {
        throw new ResourceNotFoundException('Parent category', dto.parentId);
      }
    }

    const existingCategory = await this.prisma.category.findUnique({
      where: { slug: dto.slug },
    });

    if (existingCategory) {
      throw new ResourceConflictException('Category', 'slug', dto.slug);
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
      throw new ResourceNotFoundException('Category', id);
    }

    if (dto.parentId !== undefined) {
      if (dto.parentId === id) {
        throw new ConflictException('Category cannot be its own parent');
      }

      if (dto.parentId !== null) {
        const parent = await this.prisma.category.findUnique({
          where: { id: dto.parentId },
        });

        if (!parent) {
          throw new ResourceNotFoundException('Parent category', dto.parentId);
        }

        const isDescendant = await this.isDescendantOf(dto.parentId, id);
        if (isDescendant) {
          throw new BadRequestException(
            'Cannot set a descendant category as parent (cyclic dependency detected)',
          );
        }
      }
    }

    if (dto.slug && dto.slug !== category.slug) {
      const existingCategory = await this.prisma.category.findUnique({
        where: { slug: dto.slug },
      });

      if (existingCategory) {
        throw new ResourceConflictException('Category', 'slug', dto.slug);
      }
    }

    return this.prisma.category.update({
      where: { id },
      data: {
        name: dto.name,
        slug: dto.slug,
        image: dto.image,
        segment: dto.segment,
        ...(dto.parentId !== undefined && {
          parent:
            dto.parentId === null
              ? { disconnect: true }
              : { connect: { id: dto.parentId } },
        }),
      },
    });
  }

  async remove(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
    });

    if (!category) {
      throw new ResourceNotFoundException('Category', id);
    }

    const childrenCount = await this.prisma.category.count({
      where: { parentId: id },
    });

    if (childrenCount > 0) {
      throw new ResourceInUseException('Category', 'subcategories');
    }

    const productsCount = await this.prisma.product.count({
      where: { categoryId: id },
    });

    if (productsCount > 0) {
      throw new ResourceInUseException('Category', 'products');
    }

    await this.prisma.category.delete({
      where: { id },
    });
  }

  private async isDescendantOf(
    targetId: string,
    parentId: string,
  ): Promise<boolean> {
    let currentCategory = await this.prisma.category.findUnique({
      where: { id: targetId },
      select: { parentId: true },
    });

    while (currentCategory?.parentId) {
      if (currentCategory.parentId === parentId) {
        return true;
      }
      currentCategory = await this.prisma.category.findUnique({
        where: { id: currentCategory.parentId },
        select: { parentId: true },
      });
    }

    return false;
  }
}

function productOrCategoryNotFound<T>(val: T | null): val is T {
  return val !== null;
}
