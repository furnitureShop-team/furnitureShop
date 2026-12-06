import axiosApi from '@/axios';
import { transferInventoryUnits } from '@/lib/warehouseApi';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('transferInventoryUnits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends one quantity transfer request without loading unit pages', async () => {
    const payload = {
      productId: 'product-1',
      sourceWarehouseId: 'warehouse-source',
      destinationWarehouseId: 'warehouse-destination',
      quantity: 2,
    };

    vi.mocked(axiosApi.post).mockResolvedValue({
      data: {
        transferred: 2,
        destinationWarehouse: {
          id: payload.destinationWarehouseId,
          code: 'SECOND',
          name: 'Second warehouse',
          address: null,
          isPrimary: false,
          isActive: true,
        },
      },
    } as never);

    await transferInventoryUnits(payload);

    expect(axiosApi.post).toHaveBeenCalledExactlyOnceWith(
      '/inventory/transfers/by-quantity',
      payload,
    );
    expect(axiosApi.get).not.toHaveBeenCalled();
  });
});
