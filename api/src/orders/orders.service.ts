import { BadRequestException, Injectable } from '@nestjs/common';
import { OrderStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { publicProductSelect } from '../products/public-product.select.js';
import {
  maskAddress,
  maskEmail,
  maskName,
  maskPhone,
} from '../common/utils/pii.util.js';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateOrderDto, user?: { id: string; role: Role }) {
    const productIds = dto.items.map((item) => item.productId);
    const uniqueProductIds = new Set(productIds);

    if (uniqueProductIds.size !== productIds.length) {
      throw new BadRequestException(
        'The same product cannot be added to an order more than once',
      );
    }

    if (dto.deliveryMethod === 'COURIER' && !dto.deliveryAddress) {
      throw new BadRequestException(
        'Delivery address is required for courier delivery',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      for (const item of dto.items) {
        const product = await tx.product.findUnique({
          where: { id: item.productId },
        });

        if (!product) {
          throw new ResourceNotFoundException('Product', item.productId);
        }

        const updateResult = await tx.product.updateMany({
          where: {
            id: item.productId,
            stock: {
              gte: item.quantity,
            },
          },
          data: {
            stock: {
              decrement: item.quantity,
            },
          },
        });

        if (updateResult.count === 0) {
          throw new BadRequestException(
            `Not enough stock for product "${product.name}"`,
          );
        }
      }

      const products = await tx.product.findMany({
        where: {
          id: {
            in: productIds,
          },
        },
      });

      const productsMap = new Map(
        products.map((product) => [product.id, product]),
      );

      let totalAmount = new Prisma.Decimal(0);

      const orderItems = dto.items.map((item) => {
        const product = productsMap.get(item.productId)!;
        totalAmount = totalAmount.plus(product.price.mul(item.quantity));

        return {
          productId: product.id,
          productName: product.name,
          productSlug: product.slug,
          unitPrice: product.price,
          quantity: item.quantity,
        };
      });

      return tx.order.create({
        data: {
          userId: user?.id ?? null,
          customerName: dto.customerName,
          customerPhone: dto.customerPhone,
          customerEmail: dto.customerEmail,
          paymentMethod: dto.paymentMethod,
          deliveryMethod: dto.deliveryMethod,
          deliveryAddress: dto.deliveryAddress,
          comment: dto.comment,
          totalAmount,
          items: {
            create: orderItems,
          },
        },
        include: {
          items: {
            include: {
              product: {
                select: publicProductSelect,
              },
            },
          },
        },
      });
    });
  }

  findAll() {
    return this.prisma.order.findMany({
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findOne(id: string, user?: { id: string; role: Role }) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
    });

    if (!order) {
      throw new ResourceNotFoundException('Order', id);
    }

    const isStaff = user?.role === Role.ADMIN || user?.role === Role.MANAGER;
    const isOwner = !!user && order.userId === user.id;

    if (isStaff || isOwner) {
      return order;
    }

    return {
      ...order,
      userId: null,
      customerName: maskName(order.customerName),
      customerPhone: maskPhone(order.customerPhone),
      customerEmail: maskEmail(order.customerEmail),
      deliveryAddress: maskAddress(order.deliveryAddress),
      companyName: order.companyName ? '***' : null,
      inn: order.inn ? '***' : null,
      okpo: order.okpo ? '***' : null,
      comment: null,
    };
  }

  async getPublicConfirmation(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        createdAt: true,
        totalAmount: true,
        items: {
          select: {
            productName: true,
            productSlug: true,
            unitPrice: true,
            quantity: true,
          },
        },
      },
    });

    if (!order) {
      throw new ResourceNotFoundException('Order', id);
    }

    return order;
  }

  async updateStatus(id: string, dto: UpdateOrderStatusDto) {
    const existingOrder = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
      },
    });

    if (!existingOrder) {
      throw new ResourceNotFoundException('Order', id);
    }

    if (
      dto.status === OrderStatus.CANCELED &&
      existingOrder.status !== OrderStatus.CANCELED
    ) {
      return this.prisma.$transaction(async (tx) => {
        for (const item of existingOrder.items) {
          if (item.productId) {
            await tx.product.update({
              where: { id: item.productId },
              data: {
                stock: {
                  increment: item.quantity,
                },
              },
            });
          }
        }

        return tx.order.update({
          where: { id },
          data: {
            status: dto.status,
          },
        });
      });
    }

    return this.prisma.order.update({
      where: { id },
      data: {
        status: dto.status,
      },
    });
  }
}