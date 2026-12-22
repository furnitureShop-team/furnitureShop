import {
  DeliveryFeeStatus,
  DeliveryMethod,
  NotificationType,
  OrderStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { UpdateDeliveryFeeDto } from './dto/update-delivery-fee.dto.js';
import { calculateOrderTotals } from './order-totals.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto.js';
import { publicProductSelect } from '../products/public-product.select.js';
import { PublicOrderResponseDto } from './dto/public-order-response.dto.js';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { NotificationsService } from '../notifications/notifications.service.js';
import {
  toAdminOrderResponse,
  toPublicOrderResponse,
} from './orders.mapper.js';
import { ResourceNotFoundException } from '../common/exceptions/resource-not-found.exception.js';
import { canTransition } from './order-status.policy.js';
import { GetOrdersQueryDto } from './dto/get-orders-query.dto.js';
import { AdminOrderResponseDto } from './dto/admin-order-response.dto.js';
import { getBusinessDateRange } from './order-date-range.js';

const MAX_ORDER_TOTAL = new Prisma.Decimal('9999999999.99');

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  async create(dto: CreateOrderDto, user?: { id: string; role: Role }) {
    const productIds = dto.items.map((item) => item.productId);
    const uniqueProductIds = new Set(productIds);

    if (uniqueProductIds.size !== productIds.length) {
      throw new BadRequestException(
        'The same product cannot be added to an order more than once',
      );
    }

    if (dto.deliveryMethod === 'COURIER' && !dto.deliveryAddress?.trim()) {
      throw new BadRequestException(
        'Delivery address is required for courier delivery',
      );
    }

    if (dto.deliveryMethod === 'PICKUP' && dto.deliveryAddress?.trim()) {
      throw new BadRequestException(
        'Delivery address must not be provided for pickup',
      );
    }

    const order = await this.prisma.$transaction(async (tx) => {
      for (const productId of [...productIds].sort()) {
        await tx.$queryRaw(Prisma.sql`
          SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR UPDATE
        `);
      }

      const products = await tx.product.findMany({
        where: {
          id: {
            in: productIds,
          },
          isActive: true,
        },
      });

      const productsMap = new Map(
        products.map((product) => [product.id, product]),
      );

      for (const item of dto.items) {
        if (!productsMap.has(item.productId)) {
          throw new ResourceNotFoundException('Product', item.productId);
        }

        const product = productsMap.get(item.productId);

        if (!product) {
          throw new ResourceNotFoundException('Product', item.productId);
        }

        if (!product.isActive) {
          throw new BadRequestException(
            `Product "${product.name}" is inactive or removed and cannot be ordered`,
          );
        }
      }

      for (const item of dto.items) {
        const product = productsMap.get(item.productId)!;

        if (item.quantity > product.stock) {
          throw new BadRequestException(
            `Not enough stock for product "${product.name}"`,
          );
        }
      }

      const orderItems = dto.items.map((item) => {
        const product = productsMap.get(item.productId)!;

        return {
          productId: product.id,
          productName: product.name,
          productSlug: product.slug,
          unitPrice: product.price,
          quantity: item.quantity,
        };
      });

      const deliveryFee = new Prisma.Decimal(0);

      const deliveryFeeStatus =
        dto.deliveryMethod === DeliveryMethod.PICKUP
          ? DeliveryFeeStatus.CONFIRMED
          : DeliveryFeeStatus.PENDING;

      const { totalAmount } = calculateOrderTotals(orderItems, deliveryFee);

      if (!totalAmount.isFinite() || totalAmount.gt(MAX_ORDER_TOTAL)) {
        throw new BadRequestException(
          `Order total must not exceed ${MAX_ORDER_TOTAL.toFixed(2)}`,
        );
      }

      const order = await tx.order.create({
        data: {
          userId: user?.id ?? null,
          customerName: dto.customerName,
          customerPhone: dto.customerPhone,
          customerEmail: dto.customerEmail,
          paymentMethod: dto.paymentMethod,
          deliveryMethod: dto.deliveryMethod,
          deliveryAddress:
            dto.deliveryMethod === 'COURIER' ? dto.deliveryAddress : null,
          comment: dto.comment,
          deliveryFee,
          deliveryFeeStatus,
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

      for (const item of dto.items) {
        const product = productsMap.get(item.productId)!;

        const updateResult = await tx.product.updateMany({
          where: {
            id: item.productId,
            isActive: true,
            stock: { gte: item.quantity },
          },
          data: {
            stock: { decrement: item.quantity },
          },
        });

        if (updateResult.count === 0) {
          throw new BadRequestException(
            `Not enough stock for product "${product.name}"`,
          );
        }

        if (product.inventoryManaged) {
          await this.inventoryService.reserveForOrder(
            tx,
            product.id,
            item.quantity,
            order.id,
            user?.id,
          );
        }
      }

      return order;
    });

    // After commit, without waiting: staff are told about the new order.
    void this.notifications?.notify(NotificationType.ORDER_CREATED, order.id, {
      customerName: order.customerName,
      totalAmount: String(order.totalAmount),
      currency: order.currency,
      itemsCount: dto.items.length,
    });

    return order;
  }

  async findAll(query: GetOrdersQueryDto) {
    const { search, status, startDate, endDate, page = 1, limit = 25 } = query;

    if (startDate && endDate && startDate > endDate) {
      throw new BadRequestException(
        'endDate must be the same as or later than startDate',
      );
    }

    const where: Prisma.OrderWhereInput = {};

    if (status) {
      where.status = status;
    }

    if (startDate || endDate) {
      const { start, endExclusive } = getBusinessDateRange(startDate, endDate);

      where.createdAt = {
        ...(start ? { gte: start } : {}),
        ...(endExclusive ? { lt: endExclusive } : {}),
      };
    }

    const normalizedSearch = search?.trim();

    if (normalizedSearch) {
      where.OR = [
        { customerName: { contains: normalizedSearch, mode: 'insensitive' } },
        { customerPhone: { contains: normalizedSearch, mode: 'insensitive' } },
        { id: { contains: normalizedSearch, mode: 'insensitive' } },
      ];
    }

    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.order.count({ where });
        const totalPages = Math.ceil(total / limit);

        const validPage = Math.min(page, Math.max(1, totalPages));

        const orders = await tx.order.findMany({
          where,
          include: { items: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (validPage - 1) * limit,
          take: limit,
        });

        return {
          data: orders.map((order) => toAdminOrderResponse(order)),
          total,
          page: validPage,
          limit,
          totalPages,
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      },
    );
  }

  findMine(userId: string) {
    return this.prisma.order.findMany({
      where: { userId },
      select: {
        id: true,
        status: true,
        paymentMethod: true,
        deliveryMethod: true,
        deliveryFeeStatus: true,
        totalAmount: true,
        deliveryFee: true,
        currency: true,
        createdAt: true,
        items: {
          select: {
            productName: true,
            productSlug: true,
            unitPrice: true,
            quantity: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(
    id: string,
    user?: { id: string; role: Role },
  ): Promise<AdminOrderResponseDto | PublicOrderResponseDto> {
    const isStaff = user?.role === Role.ADMIN || user?.role === Role.MANAGER;

    if (isStaff) {
      const order = await this.prisma.order.findUnique({
        where: { id },
        include: { items: true },
      });

      if (!order) {
        throw new ResourceNotFoundException('Order', id);
      }

      return toAdminOrderResponse(order);
    }

    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!order) {
      throw new ResourceNotFoundException('Order', id);
    }

    const isOwner = !!user && order.userId === user.id;

    return toPublicOrderResponse(order, isOwner);
  }

  async getPublicConfirmation(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        deliveryMethod: true,
        deliveryFeeStatus: true,
        totalAmount: true,
        deliveryFee: true,
        currency: true,
        createdAt: true,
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

  async updateDeliveryFee(id: string, dto: UpdateDeliveryFeeDto) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "Order" WHERE "id" = ${id} FOR UPDATE
      `);

      const order = await tx.order.findUnique({
        where: { id },
        include: { items: true },
      });

      if (!order) {
        throw new ResourceNotFoundException('Order', id);
      }

      if (order.deliveryMethod !== DeliveryMethod.COURIER) {
        throw new BadRequestException(
          'Delivery fee can only be set for courier delivery',
        );
      }

      if (
        order.status === OrderStatus.CANCELED ||
        order.status === OrderStatus.DELIVERED
      ) {
        throw new ConflictException(
          'Delivery fee cannot be changed for a completed order',
        );
      }

      const deliveryFee = new Prisma.Decimal(dto.deliveryFee);

      const { totalAmount } = calculateOrderTotals(
        order.items.map((item) => ({
          unitPrice: item.unitPrice,
          quantity: item.quantity,
        })),
        deliveryFee,
      );

      const updatedOrder = await tx.order.update({
        where: { id },
        data: {
          deliveryFee,
          deliveryFeeStatus: DeliveryFeeStatus.CONFIRMED,
          totalAmount,
        },
        include: { items: true },
      });

      return toAdminOrderResponse(updatedOrder);
    });
  }

  async updateStatus(id: string, dto: UpdateOrderStatusDto, actorId?: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "Order" WHERE "id" = ${id} FOR UPDATE
      `);

      const existingOrder = await tx.order.findUnique({
        where: { id },
        include: { items: true },
      });

      if (!existingOrder) {
        throw new ResourceNotFoundException('Order', id);
      }

      if (!canTransition(existingOrder.status, dto.status)) {
        throw new ConflictException(
          `Invalid status transition from ${existingOrder.status} to ${dto.status}`,
        );
      }

      if (
        dto.status === OrderStatus.DELIVERED &&
        existingOrder.deliveryMethod === DeliveryMethod.COURIER &&
        existingOrder.deliveryFeeStatus !== DeliveryFeeStatus.CONFIRMED
      ) {
        throw new BadRequestException(
          'Confirm the delivery fee before marking the order as delivered',
        );
      }

      const updated = await tx.order.updateMany({
        where: {
          id,
          status: existingOrder.status,
        },
        data: { status: dto.status },
      });

      if (updated.count === 0) {
        throw new ConflictException(
          'Order status was changed by another process. Please refresh and try again.',
        );
      }

      if (dto.status === OrderStatus.CANCELED) {
        await this.inventoryService.restoreCanceledOrder(
          tx,
          id,
          existingOrder.items,
          actorId,
        );
      } else if (dto.status === OrderStatus.DELIVERED) {
        await this.inventoryService.sellReservedOrderUnits(
          tx,
          id,
          existingOrder.items,
          actorId,
        );
      }

      const updatedOrder = await tx.order.findUnique({
        where: { id },
        include: { items: true },
      });

      if (!updatedOrder) {
        throw new ResourceNotFoundException('Order', id);
      }

      return toAdminOrderResponse(updatedOrder);
    });
  }
}
