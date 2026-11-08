import axiosApi from '@/axios';
import type {
  AdminOrder,
  AdminOrdersResponse,
  OrderStatus,
  GetOrdersParams,
} from '@/types/order';

export const getAdminOrders = async (
  params?: GetOrdersParams,
): Promise<AdminOrdersResponse> => {
  const response = await axiosApi.get<AdminOrdersResponse>('/orders', {
    params,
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
