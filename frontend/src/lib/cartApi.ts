import axios, { CanceledError } from 'axios';
import { refreshSession } from '@/axios';
import { assertAuthSession, getAuthSession } from '@/lib/authSession';
import {
  selectWishlistSession,
  useAuthStore,
  type WishlistSession,
} from '@/store/useAuthStore';
import type { Product } from '@/types/product';
import { getGuestCartProduct } from './cartProductApi';

export interface ServerCartItem {
  productId: string;
  quantity: number;
  product: Product;
}

export interface AddCartResult extends ServerCartItem {
  addedQuantity: number;
}

const publicCartClient = axios.create({ baseURL: '/api' });

export const cartApi = {
  getProduct: (productId: string): Promise<Product | null> =>
    getGuestCartProduct(publicCartClient, productId),
};

export class CartRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
    readonly replacementKey?: string,
  ) {
    super('Cart request failed (' + status + ')');
  }
}

export function isUncertainCartError(error: unknown) {
  return (
    !(error instanceof CartRequestError) ||
    error.status >= 500 ||
    error.status === 401 ||
    error.status === 403 ||
    error.status === 408 ||
    error.status === 429
  );
}

// Bind every attempt to the same login. Only a refresh verified by the
// shared session boundary can rotate this object's bearer.
export function sessionCartApi(session: WishlistSession) {
  const owner = getAuthSession();
  function checkSession() {
    assertAuthSession(owner);
    if (selectWishlistSession(useAuthStore.getState()) !== session) {
      throw new CanceledError('Cart session changed');
    }
  }
  async function request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
    key?: string,
  ): Promise<T> {
    checkSession();
    const send = (token: string) =>
      fetch('/api/cart/v2' + path, {
        method,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([owner, AbortSignal.timeout(15_000)]),
        headers: {
          Authorization: 'Bearer ' + token,
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...(key && { 'Idempotency-Key': key }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const initialToken = session.accessToken;
    let response = await send(initialToken);
    checkSession();
    if (response.status === 401) {
      if (session.accessToken === initialToken) await refreshSession(owner);
      checkSession();
      response = await send(session.accessToken);
      checkSession();
    }
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      // An old API has no versioned cart route. Keep the recovery journal.
      if (response.status === 404) {
        if (
          ![
            'Product not found or inactive',
            'Cart item not found',
            'Cart mutation receipt not found',
          ].includes(error?.message)
        )
          throw new CartRequestError(503);
      }
      throw new CartRequestError(
        response.status,
        typeof error?.code === 'string' ? error.code : undefined,
        typeof error?.replacementKey === 'string'
          ? error.replacementKey
          : undefined,
      );
    }
    const data = (await response.json()) as T;
    checkSession();
    return data;
  }
  return {
    issueKey: async () => {
      const { key } = await request<{ key: string }>('/key');
      if (typeof key !== 'string' || !/^v2:\d{13}:[0-9a-f-]{36}$/i.test(key))
        throw new Error('Invalid issued cart key');
      return key;
    },
    receipt: (key: string) =>
      request<AddCartResult>('/receipts/' + encodeURIComponent(key)),
    get: () => request<{ items: ServerCartItem[] }>(''),
    merge: (items: { productId: string; quantity: number }[], key: string) =>
      request<{ items: ServerCartItem[] }>('/merge', 'POST', { items }, key),
    add: (productId: string, quantity: number, key: string) =>
      request<AddCartResult>('/items', 'POST', { productId, quantity }, key),
    update: (productId: string, quantity: number, key: string) =>
      request<ServerCartItem>(
        '/items/' + encodeURIComponent(productId),
        'PATCH',
        { quantity },
        key,
      ),
    remove: (productId: string, key: string) =>
      request<{ success: boolean }>(
        '/items/' + encodeURIComponent(productId),
        'DELETE',
        undefined,
        key,
      ),
    clear: (key: string) =>
      request<{ success: boolean }>('', 'DELETE', undefined, key),
  };
}
