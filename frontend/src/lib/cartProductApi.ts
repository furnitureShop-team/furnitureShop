import { isAxiosError, type AxiosInstance } from 'axios';

import type { Product } from '@/types/product';

export async function getPublicProductById(
  productId: string,
  locale: string,
  signal?: AbortSignal,
): Promise<Product | null> {
  try {
    const params = new URLSearchParams({ locale });
    const response = await fetch(
      `/api/products/${encodeURIComponent(productId)}?${params}`,
      { cache: 'no-store', signal },
    );
    if (response.status === 404) return null;
    if (!response.ok)
      throw new Error(`Product request failed (${response.status})`);
    return (await response.json()) as Product;
  } catch (error) {
    if (signal?.aborted) throw error;
    throw error;
  }
}

export async function getGuestCartProduct(
  axiosApi: Pick<AxiosInstance, 'get'>,
  productId: string,
  locale = 'ru',
): Promise<Product | null> {
  try {
    const { data } = await axiosApi.get<Product>(
      `/products/${encodeURIComponent(productId)}`,
      { params: { locale } },
    );
    return data;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
}
