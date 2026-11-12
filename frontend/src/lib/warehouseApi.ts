import axiosApi from '@/axios';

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
  slug: string;
  stock: number;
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
  const pageSize = 100;
  const firstPageResponse = await axiosApi.get<InventoryPage<WarehouseProduct>>(
    '/products',
    { params: { page: 1, limit: pageSize } },
  );
  const firstPage = firstPageResponse.data;

  if (!Array.isArray(firstPage.data)) {
    throw new Error('GET /products returned an invalid paginated response');
  }

  const remainingPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.totalPages - 1) }, (_, index) =>
      axiosApi.get<InventoryPage<WarehouseProduct>>('/products', {
        params: { page: index + 2, limit: pageSize },
      }),
    ),
  );

  return [
    ...firstPage.data,
    ...remainingPages.flatMap(({ data }) => {
      if (!Array.isArray(data.data)) {
        throw new Error('GET /products returned an invalid paginated response');
      }

      return data.data;
    }),
  ];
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
  const limit = 100;
  const pageCount = Math.ceil(payload.quantity / limit);
  const pages = await Promise.all(
    Array.from({ length: pageCount }, (_, index) =>
      getInventoryUnits(index + 1, limit, {
        productId: payload.productId,
        warehouseId: payload.sourceWarehouseId,
        status: 'IN_STOCK',
      }),
    ),
  );
  const units = pages.flatMap((page) => page.data);
  if (units.length < payload.quantity) {
    throw new Error('INSUFFICIENT_STOCK');
  }

  const response = await axiosApi.post<{
    transferred: number;
    destinationWarehouse: Warehouse;
  }>('/inventory/transfers', {
    barcodes: units.slice(0, payload.quantity).map((unit) => unit.barcode),
    destinationWarehouseId: payload.destinationWarehouseId,
    ...(payload.note && { note: payload.note }),
  });
  return response.data;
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
