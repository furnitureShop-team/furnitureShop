import axiosApi from "@/axios";

export interface AnalyticsSummary {
  totalOrders: number;
  totalRevenue: string;
  newOrders: number;
  processingOrders: number;
  deliveredOrders: number;
  canceledOrders: number;
  totalUsers: number;
  totalProducts: number;
}

export const getAnalyticsSummary = async () => {
  const response =
    await axiosApi.get<AnalyticsSummary>("/analytics/summary");

  return response.data;
};