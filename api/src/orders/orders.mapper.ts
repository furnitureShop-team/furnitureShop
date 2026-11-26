import { Prisma } from '@prisma/client';
import { PublicOrderResponseDto } from './dto/public-order-response.dto.js';
import {
  maskAddress,
  maskEmail,
  maskName,
  maskPhone,
} from '../common/utils/pii.util.js';
import { AdminOrderResponseDto } from './dto/admin-order-response.dto.js';
import { ORDER_STATUS_TRANSITIONS } from './order-status.policy.js';

export type OrderWithItems = Prisma.OrderGetPayload<{
  include: { items: true };
}>;

export type OrderWithProduct = Prisma.OrderGetPayload<{
  include: { items: { include: { product: true } } };
}>;

export function toPublicOrderResponse(
  order: OrderWithItems,
  isOwner: boolean,
): PublicOrderResponseDto {
  return {
    id: order.id,
    status: order.status,
    paymentMethod: order.paymentMethod,
    deliveryMethod: order.deliveryMethod,
    deliveryFeeStatus: order.deliveryFeeStatus,
    totalAmount: order.totalAmount.toString(),
    deliveryFee: order.deliveryFee.toString(),
    currency: order.currency,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: order.items.map((item) => ({
      productName: item.productName,
      productSlug: item.productSlug,
      unitPrice: item.unitPrice.toString(),
      quantity: item.quantity,
    })),
    customer: {
      name: isOwner ? order.customerName : maskName(order.customerName),
      phone: isOwner ? order.customerPhone : maskPhone(order.customerPhone),
      email: order.customerEmail
        ? isOwner
          ? order.customerEmail
          : maskEmail(order.customerEmail)
        : null,
      deliveryAddress: order.deliveryAddress
        ? isOwner
          ? order.deliveryAddress
          : maskAddress(order.deliveryAddress)
        : null,
      companyName: order.companyName
        ? isOwner
          ? order.companyName
          : '***'
        : null,
      inn: order.inn ? (isOwner ? order.inn : '***') : null,
      okpo: order.okpo ? (isOwner ? order.okpo : '***') : null,
    },
    comment: isOwner ? order.comment : null,
    userId: isOwner ? order.userId : null,
  };
}

export type OrderWithProductAndUser = Prisma.OrderGetPayload<{
  include: {
    items: { include: { product: true } };
    user: { select: { email: true; username: true } };
  };
}>;

export function toAdminOrderResponse(
  order: OrderWithProductAndUser | OrderWithProduct,
): AdminOrderResponseDto {
  return {
    id: order.id,
    status: order.status,
    paymentMethod: order.paymentMethod,
    deliveryMethod: order.deliveryMethod,
    deliveryFeeStatus: order.deliveryFeeStatus,
    userId: order.userId,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerEmail: order.customerEmail,
    userType: order.userType,
    companyName: order.companyName,
    inn: order.inn,
    okpo: order.okpo,
    deliveryAddress: order.deliveryAddress,
    comment: order.comment,
    totalAmount: order.totalAmount.toString(),
    deliveryFee: order.deliveryFee.toString(),
    currency: order.currency,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      productSlug: item.productSlug,
      unitPrice: item.unitPrice.toString(),
      quantity: item.quantity,
    })),
    availableTransitions: ORDER_STATUS_TRANSITIONS[order.status] ?? [],
  };
}
