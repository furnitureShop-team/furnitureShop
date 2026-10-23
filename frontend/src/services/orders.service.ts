import axiosApi from "@/axios";

export interface CreateOrderItemDto {
  productId: string;
  quantity: number;
}

export interface CreateOrderDto {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deliveryAddress: string;
  items: CreateOrderItemDto[];
}

export interface PublicOrderConfirmationItem {
  id: string;
  productId: string;
  quantity: number;
  price: string | number;
  product?: {
    id: string;
    name: string;
  };
}

export interface PublicOrderConfirmation {
  id: string;
  orderNumber?: string;
  status: string;
  totalPrice?: string | number;
  totalSum?: string | number;
  createdAt: string;
  items: PublicOrderConfirmationItem[];
}

export async function createOrder(
  dto: CreateOrderDto,
): Promise<{ id: string; [key: string]: unknown }> {
  const { data } = await axiosApi.post("/orders", dto);
  return data;
}

export async function getOrderConfirmation(
  orderId: string,
): Promise<PublicOrderConfirmation> {
  const { data } = await axiosApi.get<PublicOrderConfirmation>(
    `/orders/${orderId}/confirmation`,
  );
  return data;
}
