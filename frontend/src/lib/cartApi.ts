import axiosApi from '@/axios';
import type { Product } from '@/types/product';
import { getGuestCartProduct } from './cartProductApi';

export interface ServerCartItem {
  productId: string;
  quantity: number;
  product: Product;
}

export const cartApi = {
  getProduct: (productId: string, locale = 'ru'): Promise<Product | null> =>
    getGuestCartProduct(axiosApi, productId, locale),
  get: async (): Promise<{ items: ServerCartItem[] }> => {
    const { data } = await axiosApi.get<{ items: ServerCartItem[] }>('/cart');
    return data;
  },
  add: async (productId: string, quantity: number): Promise<ServerCartItem> => {
    const { data } = await axiosApi.post<ServerCartItem>('/cart/items', {
      productId,
      quantity,
    });
    return data;
  },
  update: async (
    productId: string,
    quantity: number,
  ): Promise<ServerCartItem> => {
    const { data } = await axiosApi.patch<ServerCartItem>(
      `/cart/items/${productId}`,
      { quantity },
    );
    return data;
  },
  remove: async (productId: string): Promise<void> => {
    await axiosApi.delete(`/cart/items/${productId}`);
  },
  clear: async (): Promise<void> => {
    await axiosApi.delete('/cart');
  },
  merge: async (
    items: { productId: string; quantity: number }[],
  ): Promise<{ items: ServerCartItem[] }> => {
    const { data } = await axiosApi.post<{ items: ServerCartItem[] }>(
      '/cart/merge',
      { items },
    );
    return data;
  },
};
