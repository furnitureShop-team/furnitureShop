import axiosApi from "@/axios";
import type { AdminOrder, OrderStatus } from "@/types/order";

export const getAdminOrders = async () => {
  const response =
    await axiosApi.get<AdminOrder[]>("/orders");

  return response.data;
};

export const updateAdminOrderStatus = async (
  orderId: string,
  status: OrderStatus,
) => {
  const response = await axiosApi.patch<AdminOrder>(
    `/orders/${orderId}`,
    { status },
  );

  return response.data;
};