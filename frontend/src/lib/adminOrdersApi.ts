import axiosApi from '@/axios';
import type {
  AdminOrder,
  AdminOrdersResponse,
  OrderStatus,
  GetOrdersParams,
} from '@/types/order';

export const getAdminOrders = async (
  params?: GetOrdersParams,
  signal?: AbortSignal,
): Promise<AdminOrdersResponse> => {
  const response = await axiosApi.get<AdminOrdersResponse>('/orders', {
    params,
    signal,
  });
  return response.data;
};

export const updateAdminOrderStatus = async (
  orderId: string,
  status: OrderStatus,
): Promise<AdminOrder> => {
  const response = await axiosApi.patch<AdminOrder>(`/orders/${orderId}`, {
    status,
  });
  return response.data;
};

export const getAdminOrder = async (orderId: string): Promise<AdminOrder> => {
  const response = await axiosApi.get<AdminOrder>(
    `/orders/${encodeURIComponent(orderId)}`,
  );

  return response.data;
};

export const updateAdminOrderDeliveryFee = async (
  orderId: string,
  deliveryFee: string,
): Promise<AdminOrder> => {
  const response = await axiosApi.patch<AdminOrder>(
    `/orders/${encodeURIComponent(orderId)}/delivery-fee`,
    { deliveryFee },
  );

  return response.data;
};
