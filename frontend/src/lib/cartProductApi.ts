import { isAxiosError, type AxiosInstance } from 'axios';

import type { Product } from '@/types/product';

export async function getGuestCartProduct(
  axiosApi: Pick<AxiosInstance, 'get'>,
  productId: string,
): Promise<Product | null> {
  try {
    const { data } = await axiosApi.get<Product>(
      `/products/${encodeURIComponent(productId)}`,
    );
    return data;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
}
