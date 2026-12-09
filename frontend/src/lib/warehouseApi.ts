import axiosApi from '@/axios';
import { isAxiosError } from 'axios';

export type UnitStatus =
  'IN_STOCK' | 'RESERVED' | 'SOLD' | 'WRITTEN_OFF' | 'LOST';

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  address: string | null;
  isPrimary: boolean;
  isActive: boolean;
}

export interface WarehouseProduct {
  id: string;
  name: string;
  isActive: boolean;
}

export interface InventoryUnit {
  id: string;
  barcode: string;
  status: UnitStatus;
  createdAt: string;
  product: { id: string; name: string; slug: string };
  warehouse: { id: string; code: string; name: string };
}

export interface StockMovement {
  id: string;
  type: string;
  note: string | null;
  createdAt: string;
  productUnit: {
    product: { name: string };
  };
  actor: { username: string; displayName: string | null } | null;
  fromWarehouse: { name: string } | null;
  toWarehouse: { name: string } | null;
}

export interface InventoryPage<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface UnitFilters {
  search?: string;
  productId?: string;
  warehouseId?: string;
  status?: UnitStatus;
  dateFrom?: string;
  dateTo?: string;
}

export interface MovementFilters {
  search?: string;
  type?: string;
  dateFrom?: string;
  dateTo?: string;
}

export const WAREHOUSE_PAGE_SIZE = 25;

export const getWarehouses = async () => {
  const response = await axiosApi.get<Warehouse[]>('/inventory/warehouses');
  return response.data;
};

export const getWarehouseProducts = async () => {
  const response = await axiosApi.get<WarehouseProduct[]>(
    '/inventory/products',
  );

  if (!Array.isArray(response.data)) {
    throw new Error('GET /inventory/products returned an invalid response');
  }

  return response.data;
};

export const getInventoryUnits = async (
  page = 1,
  limit = WAREHOUSE_PAGE_SIZE,
  filters: UnitFilters = {},
) => {
  const response = await axiosApi.get<InventoryPage<InventoryUnit>>(
    '/inventory/units',
    { params: { page, limit, ...filters } },
  );
  return response.data;
};

export const getStockMovements = async (
  page = 1,
  limit = WAREHOUSE_PAGE_SIZE,
  filters: MovementFilters = {},
) => {
  const response = await axiosApi.get<InventoryPage<StockMovement>>(
    '/inventory/movements',
    { params: { page, limit, ...filters } },
  );
  return response.data;
};

export const receiveInventory = async (payload: {
  productId: string;
  warehouseId: string;
  quantity: number;
  note?: string;
}) => {
  const response = await axiosApi.post<{
    received: number;
  }>('/inventory/receive', payload);
  return response.data;
};

export const transferInventoryUnits = async (payload: {
  productId: string;
  sourceWarehouseId: string;
  quantity: number;
  destinationWarehouseId: string;
  note?: string;
}) => {
  try {
    const response = await axiosApi.post<{
      transferred: number;
      destinationWarehouse: Warehouse;
    }>('/inventory/transfers/by-quantity', payload);

    return response.data;
  } catch (error) {
    const message = isAxiosError<{ message?: string | string[] }>(error)
      ? error.response?.data?.message
      : undefined;

    if (
      message === 'INSUFFICIENT_STOCK' ||
      (Array.isArray(message) && message.includes('INSUFFICIENT_STOCK'))
    ) {
      throw new Error('INSUFFICIENT_STOCK');
    }

    throw error;
  }
};

export const updateInventoryUnitStatus = async (
  unitId: string,
  payload: { status: 'WRITTEN_OFF' | 'LOST'; note?: string },
) => {
  const response = await axiosApi.patch<InventoryUnit>(
    `/inventory/units/${encodeURIComponent(unitId)}/status`,
    payload,
  );
  return response.data;
};
