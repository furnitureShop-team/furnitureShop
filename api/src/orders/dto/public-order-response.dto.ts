import {
  DeliveryFeeStatus,
  OrderStatus,
  PaymentMethod,
  DeliveryMethod,
} from '@prisma/client';

export class PublicOrderItemDto {
  productName: string;
  productSlug: string;
  unitPrice: string;
  quantity: number;
}

export class PublicOrderCustomerDto {
  name: string | null;
  phone: string | null;
  email: string | null;
  deliveryAddress: string | null;
  companyName: string | null;
  inn: string | null;
  okpo: string | null;
}

export class PublicOrderResponseDto {
  id: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  deliveryMethod: DeliveryMethod;
  deliveryFeeStatus: DeliveryFeeStatus;
  totalAmount: string;
  deliveryFee: string;
  currency: string;
  createdAt: Date;
  updatedAt: Date;
  items: PublicOrderItemDto[];
  customer: PublicOrderCustomerDto;
  comment: string | null;
  userId: string | null;
}
