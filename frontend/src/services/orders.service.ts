import axiosApi from '@/axios';
import type {
  CustomerOrder,
  DeliveryFeeStatus,
  DeliveryMethod,
  OrderStatus,
  PaymentMethod,
} from '@/types/order';

export interface CreateOrderItemDto {
  productId: string;
  quantity: number;
}

export interface CreateOrderDto {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  paymentMethod: PaymentMethod;
  deliveryMethod: DeliveryMethod;
  deliveryAddress?: string;
  items: CreateOrderItemDto[];
}

export interface PublicOrderConfirmationItem {
  productName: string;
  productSlug: string;
  quantity: number;
  unitPrice: string | number;
}

export interface PublicOrderConfirmation {
  id: string;
  status: OrderStatus;
  deliveryMethod: DeliveryMethod;
  deliveryFeeStatus: DeliveryFeeStatus;
  totalAmount: string | number;
  deliveryFee: string | number;
  currency: string;
  createdAt: string;
  items: PublicOrderConfirmationItem[];
}

export async function createOrder(
  dto: CreateOrderDto,
): Promise<{ id: string }> {
  const { data } = await axiosApi.post<{ id: string }>('/orders', dto);
  return data;
}

export async function getOrderConfirmation(
  orderId: string,
): Promise<PublicOrderConfirmation> {
  const { data } = await axiosApi.get<PublicOrderConfirmation>(
    `/orders/${encodeURIComponent(orderId)}/confirmation`,
  );
  return data;
}

export async function getMyOrders(): Promise<CustomerOrder[]> {
  const { data } = await axiosApi.get<CustomerOrder[]>('/orders/my');
  return data;
}
