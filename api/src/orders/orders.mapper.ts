import { Prisma } from '@prisma/client';
import { PublicOrderResponseDto } from './dto/public-order-response.dto.js';
import {
  maskAddress,
  maskEmail,
  maskName,
  maskPhone,
} from '../common/utils/pii.util.js';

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
