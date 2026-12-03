import {
  OrderStatus,
  PaymentMethod,
  DeliveryMethod,
  DeliveryFeeStatus,
  UserType,
} from '@prisma/client';

export class AdminOrderResponseDto {
  id: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  deliveryMethod: DeliveryMethod;
  deliveryFeeStatus: DeliveryFeeStatus;

  userId: string | null;

  customerName: string;
  customerPhone: string;
  customerEmail: string | null;

  userType: UserType;
  companyName: string | null;
  inn: string | null;
  okpo: string | null;

  deliveryAddress: string | null;
  comment: string | null;

  totalAmount: string;
  deliveryFee: string;
  currency: string;

  createdAt: Date;
  updatedAt: Date;

  items: Array<{
    id: string;
    productId: string | null;
    productName: string;
    productSlug: string;
    unitPrice: string;
    quantity: number;
  }>;

  availableTransitions: readonly OrderStatus[];
}
