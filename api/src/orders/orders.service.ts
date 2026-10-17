import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { publicProductSelect } from '../products/public-product.select.js';
import { maskAddress, maskEmail, maskName, maskPhone } from "../common/utils/pii.util.js";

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

    const products = await this.prisma.product.findMany({
      where: {
        id: {
          in: productIds,
        },
      },
    });

    const productsMap = new Map(
      products.map((product) => [product.id, product]),
    );

    for (const item of dto.items) {
      const product = productsMap.get(item.productId);

      if (!product) {
        throw new ResourceNotFoundException('Product', item.productId);
      }

      if (item.quantity > product.stock) {
        throw new BadRequestException(
          `Not enough stock for product "${product.name}"`,
        );
      }
    }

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

    return this.prisma.order.create({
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
    await this.findOne(id);

    return this.prisma.order.update({
      where: { id },
      data: {
        status: dto.status,
      },
    });
  }
}