import axiosApi from '@/axios';

export type ManagerOrderStatus =
  'NEW' | 'PROCESSING' | 'DELIVERED' | 'CANCELED';

export interface ManagerRecentOrder {
  id: string;
  status: ManagerOrderStatus;
  totalAmount: string;
  createdAt: string;
}

export interface ManagerSummary {
  totalOrders: number;
  newOrders: number;
  processingOrders: number;
  deliveredOrders: number;
  canceledOrders: number;
  latestOrders: ManagerRecentOrder[];
}

export const getManagerSummary = async (
  signal?: AbortSignal,
): Promise<ManagerSummary> => {
  const response = await axiosApi.get<ManagerSummary>(
    '/analytics/manager/summary',
    { signal },
  );

  return response.data;
};
