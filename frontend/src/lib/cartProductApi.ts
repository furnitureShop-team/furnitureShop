import type { AxiosInstance } from 'axios';
import type { Product } from '@/types/product';

export async function getGuestCartProduct(
  axiosApi: Pick<AxiosInstance, 'get'>,
  productId: string,
): Promise<Product> {
  const { data } = await axiosApi.get<Product>(
    `/products/${encodeURIComponent(productId)}`,
  );

  return data;
}
