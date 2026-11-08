import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { MergeCartDto } from './dto/merge-cart.dto.js';
import { publicProductSelect } from '../products/public-product.select.js';

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(userId: string) {
    const items = await this.prisma.cartItem.findMany({
      where: { userId },
      include: { product: { select: publicProductSelect } },
      orderBy: { createdAt: 'asc' },
    });

    const validItems = items
      .filter((item) => item.product.isActive)
      .map((item) => ({
        productId: item.productId,
        quantity: Math.min(item.quantity, item.product.stock),
        product: item.product,
      }));

    return { items: validItems };
  }

  async addItem(userId: string, productId: string, quantity: number) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, isActive: true, stock: true },
    });

    if (!product || !product.isActive) {
      throw new NotFoundException('Product not found or inactive');
    }

    if (product.stock <= 0) {
      throw new BadRequestException('Product is out of stock');
    }

    const safeQuantity = Math.min(quantity, product.stock);

    const item = await this.prisma.cartItem.upsert({
      where: { userId_productId: { userId, productId } },
      create: { userId, productId, quantity: safeQuantity },
      update: { quantity: { increment: safeQuantity } },
      include: { product: { select: publicProductSelect } },
    });

    if (item.quantity > product.stock) {
      return this.prisma.cartItem.update({
        where: { id: item.id },
        data: { quantity: product.stock },
        include: { product: { select: publicProductSelect } },
      });
    }

    return item;
  }

  async updateQuantity(userId: string, productId: string, quantity: number) {
    const item = await this.prisma.cartItem.findUnique({
      where: { userId_productId: { userId, productId } },
      include: { product: { select: { stock: true, isActive: true } } },
    });

    if (!item) throw new NotFoundException('Cart item not found');
    if (!item.product.isActive)
      throw new BadRequestException('Product is inactive');

    const safeQuantity = Math.min(quantity, item.product.stock);

    if (safeQuantity <= 0) {
      await this.prisma.cartItem.delete({ where: { id: item.id } });
      return { productId, quantity: 0 };
    }

    return this.prisma.cartItem.update({
      where: { id: item.id },
      data: { quantity: safeQuantity },
      include: { product: { select: publicProductSelect } },
    });
  }

  async removeItem(userId: string, productId: string) {
    await this.prisma.cartItem.deleteMany({ where: { userId, productId } });
    return { success: true };
  }

  async clearCart(userId: string) {
    await this.prisma.cartItem.deleteMany({ where: { userId } });
    return { success: true };
  }

  async mergeGuestCart(userId: string, dto: MergeCartDto) {
    if (dto.items.length === 0) return this.getCart(userId);

    const products = await this.prisma.product.findMany({
      where: { id: { in: dto.items.map((i) => i.productId) }, isActive: true },
      select: { id: true, stock: true },
    });

    const productMap = new Map(products.map((p) => [p.id, p]));

    const validMerges = dto.items
      .map((item) => {
        const product = productMap.get(item.productId);
        if (!product || product.stock <= 0) return null;
        return {
          productId: item.productId,
          quantity: Math.min(item.quantity, product.stock),
        };
      })
      .filter(
        (item): item is { productId: string; quantity: number } =>
          item !== null,
      );

    if (validMerges.length === 0) return this.getCart(userId);

    const existingCartItems = await this.prisma.cartItem.findMany({
      where: {
        userId,
        productId: { in: validMerges.map((i) => i.productId) },
      },
      select: { productId: true, quantity: true },
    });

    const existingMap = new Map(
      existingCartItems.map((i) => [i.productId, i.quantity]),
    );

    await this.prisma.$transaction(
      validMerges.map((item) => {
        const existingQty = existingMap.get(item.productId) ?? 0;

        const finalQuantity = Math.max(existingQty, item.quantity);

        return this.prisma.cartItem.upsert({
          where: { userId_productId: { userId, productId: item.productId } },
          create: {
            userId,
            productId: item.productId,
            quantity: finalQuantity,
          },
          update: { quantity: finalQuantity },
        });
      }),
    );

    return this.getCart(userId);
  }
}
