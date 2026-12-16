import axios, { isAxiosError, type AxiosInstance } from 'axios';

import type { Locale } from '@/i18n/routing';
import type { Product } from '@/types/product';

export async function getGuestCartProduct(
  axiosApi: Pick<AxiosInstance, 'get'>,
  productId: string,
  options?: { locale: Locale; signal: AbortSignal },
): Promise<Product | null> {
  try {
    const { data } = await axiosApi.get<Product>(
      `/products/${encodeURIComponent(productId)}`,
      options && {
        params: { locale: options.locale },
        signal: options.signal,
        timeout: 10_000,
      },
    );
    return data;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) {
      return null;
    }
    throw error;
  }
}

const publicClient = axios.create({
  baseURL: '/api',
  headers: { 'Cache-Control': 'no-cache' },
});

export async function getPublicProductById(
  productId: string,
  locale: Locale,
  signal: AbortSignal,
  client: Pick<AxiosInstance, 'get'> = publicClient,
): Promise<Product | null> {
  const product = await getGuestCartProduct(client, productId, {
    locale,
    signal,
  });

  if (product === null) return null;
  if (
    typeof product?.id !== 'string' ||
    typeof product.name !== 'string' ||
    typeof product.price !== 'string' ||
    !Number.isFinite(Number(product.price)) ||
    !Number.isSafeInteger(product.stock) ||
    product.stock < 0 ||
    typeof product.currency !== 'string'
  ) {
    throw new Error('Invalid public product response');
  }

  return product.id === productId ? product : null;
}
