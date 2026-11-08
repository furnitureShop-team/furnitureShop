'use client';

import { useSyncExternalStore } from 'react';
import { create, type StoreApi } from 'zustand';
import { persist } from 'zustand/middleware';
import { getProductById } from '@/lib/api';
import { cartApi, type ServerCartItem } from '@/lib/cartApi';
import type { Product } from '@/types/product';

export interface CartEntry {
  productId: string;
  quantity: number;
}

export interface CartItem extends Product {
  quantity: number;
}

interface CartStore {
  mode: 'guest' | 'authed';
  items: CartEntry[];
  products: Record<string, Product>;
  status: 'idle' | 'loading' | 'ready' | 'error';

  isMergeCompleted: boolean;
  isMergePending: boolean;

  setMode: (mode: 'guest' | 'authed') => Promise<void>;
  addToCart: (product: Product, quantity?: number) => Promise<void>;
  updateQuantity: (productId: string, quantity: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: () => Promise<void>;

  getTotalCount: () => number;
  getTotalPrice: () => number;
}

function getStock(product: Product): number {
  return Math.max(0, product.stock);
}

function readSavedItems(savedState: unknown): CartEntry[] {
  if (!savedState || typeof savedState !== 'object') return [];
  const savedItems = (savedState as { items?: unknown }).items;
  if (!Array.isArray(savedItems)) return [];
  const quantities = new Map<string, number>();
  for (const value of savedItems) {
    if (!value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const productId = item.productId ?? item.id;
    const quantity = item.quantity;
    if (
      typeof productId !== 'string' ||
      productId.length === 0 ||
      typeof quantity !== 'number' ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    )
      continue;
    quantities.set(
      productId,
      Math.min(
        Number.MAX_SAFE_INTEGER,
        (quantities.get(productId) ?? 0) + quantity,
      ),
    );
  }
  return Array.from(quantities, ([productId, quantity]) => ({
    productId,
    quantity,
  }));
}

function applyServerCart(
  items: ServerCartItem[],
  set: StoreApi<CartStore>['setState'],
) {
  const products: Record<string, Product> = {};
  const entries: CartEntry[] = items.map((i) => {
    products[i.productId] = i.product;
    return { productId: i.productId, quantity: i.quantity };
  });
  set({ items: entries, products, status: 'ready' });
}

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      mode: 'guest',
      items: [],
      products: {},
      status: 'idle',
      isMergeCompleted: false,
      isMergePending: false,

      setMode: async (mode) => {
        const state = get();
        if (state.mode === mode) return;

        if (mode === 'guest') {
          set({
            mode: 'guest',
            items: [],
            products: {},
            status: 'idle',
            isMergeCompleted: false,
          });
          return;
        }

        if (state.isMergeCompleted) {
          set({ mode: 'authed', status: 'loading' });
          try {
            const data = await cartApi.get();
            applyServerCart(data.items, set);
          } catch {
            set({ status: 'error' });
          }
          return;
        }

        if (state.isMergePending) return;

        const guestItems = state.items.map(({ productId, quantity }) => ({
          productId,
          quantity,
        }));

        set({ mode: 'authed', status: 'loading', isMergePending: true });

        try {
          if (guestItems.length > 0) {
            const data = await cartApi.merge(guestItems);
            applyServerCart(data.items, set);
            useCartStore.persist.clearStorage();
          } else {
            const data = await cartApi.get();
            applyServerCart(data.items, set);
          }
          set({ isMergeCompleted: true, isMergePending: false });
        } catch (error) {
          set({ status: 'error', isMergePending: false, mode: 'guest' });
          console.error('Cart merge failed', error);
        }
      },

      addToCart: async (product, quantity = 1) => {
        if (!Number.isSafeInteger(quantity) || quantity <= 0) return;

        if (get().mode === 'guest') {
          set((state) => {
            const existing = state.items.find(
              (item) => item.productId === product.id,
            );
            const nextQuantity = Math.min(
              (existing?.quantity ?? 0) + quantity,
              getStock(product),
            );
            const otherItems = state.items.filter(
              (item) => item.productId !== product.id,
            );
            return {
              products: { ...state.products, [product.id]: product },
              items:
                nextQuantity > 0
                  ? [
                      ...otherItems,
                      { productId: product.id, quantity: nextQuantity },
                    ]
                  : otherItems,
            };
          });
          return;
        }

        const prevItems = get().items;
        const prevProducts = get().products;

        set((state) => {
          const existing = state.items.find((i) => i.productId === product.id);
          const nextQty = Math.min(
            (existing?.quantity ?? 0) + quantity,
            getStock(product),
          );
          const others = state.items.filter((i) => i.productId !== product.id);
          return {
            products: { ...state.products, [product.id]: product },
            items:
              nextQty > 0
                ? [...others, { productId: product.id, quantity: nextQty }]
                : others,
          };
        });

        try {
          const data = await cartApi.add(product.id, quantity);
          set((state) => {
            const others = state.items.filter(
              (i) => i.productId !== product.id,
            );
            return {
              items: [
                ...others,
                { productId: data.productId, quantity: data.quantity },
              ],
              products: { ...state.products, [data.productId]: data.product },
            };
          });
        } catch (e) {
          set({ items: prevItems, products: prevProducts });
          throw e;
        }
      },

      updateQuantity: async (productId, quantity) => {
        if (get().mode === 'guest') {
          if (!Number.isSafeInteger(quantity)) return;
          if (quantity <= 0) {
            get().removeFromCart(productId);
            return;
          }
          const product = get().products[productId];
          if (!product) return;
          const nextQuantity = Math.min(quantity, getStock(product));
          if (nextQuantity === 0) {
            get().removeFromCart(productId);
            return;
          }
          set((state) => ({
            items: state.items.map((item) =>
              item.productId === productId
                ? { ...item, quantity: nextQuantity }
                : item,
            ),
          }));
          return;
        }

        if (!Number.isSafeInteger(quantity)) return;
        if (quantity <= 0) {
          await get().removeFromCart(productId);
          return;
        }

        const prevItems = get().items;
        set((state) => ({
          items: state.items.map((i) =>
            i.productId === productId ? { ...i, quantity } : i,
          ),
        }));

        try {
          const data = await cartApi.update(productId, quantity);
          set((state) => ({
            items: state.items.map((i) =>
              i.productId === productId ? { ...i, quantity: data.quantity } : i,
            ),
            products: { ...state.products, [data.productId]: data.product },
          }));
        } catch {
          set({ items: prevItems });
        }
      },

      removeFromCart: async (productId) => {
        if (get().mode === 'guest') {
          set((state) => ({
            items: state.items.filter((i) => i.productId !== productId),
          }));
          return;
        }

        const prevItems = get().items;
        set((state) => ({
          items: state.items.filter((i) => i.productId !== productId),
        }));

        try {
          await cartApi.remove(productId);
        } catch {
          set({ items: prevItems });
        }
      },

      clearCart: async () => {
        if (get().mode === 'guest') {
          set({ items: [], products: {} });
          return;
        }

        const prevItems = get().items;
        const prevProducts = get().products;
        set({ items: [], products: {} });

        try {
          await cartApi.clear();
        } catch {
          set({ items: prevItems, products: prevProducts });
        }
      },

      refreshCart: async () => {
        if (get().status === 'loading') return;

        if (get().mode === 'authed') {
          set({ status: 'loading' });
          try {
            const data = await cartApi.get();
            applyServerCart(data.items, set);
          } catch {
            set({ status: 'error' });
          }
          return;
        }

        const productIds = get().items.map((item) => item.productId);
        set({ status: 'loading' });
        try {
          const results = await Promise.all(
            productIds.map(async (productId) => {
              const product = await getProductById(productId);
              return [productId, product] as const;
            }),
          );
          set((state) => {
            const products = { ...state.products };
            for (const [productId, product] of results) {
              if (product) products[productId] = product;
              else delete products[productId];
            }
            const items = state.items.flatMap((item) => {
              const product = products[item.productId];
              if (!product) return [];
              const quantity = Math.min(item.quantity, getStock(product));
              return quantity > 0 ? [{ ...item, quantity }] : [];
            });
            return { products, items, status: 'ready' };
          });
        } catch {
          set({ status: 'error' });
        }
      },

      getTotalCount: () =>
        get().items.reduce((total, item) => total + item.quantity, 0),

      getTotalPrice: () => {
        const { items, products } = get();
        return items.reduce((total, item) => {
          const product = products[item.productId];
          if (!product) return total;
          const price = Number(product.price) || 0;
          return total + price * item.quantity;
        }, 0);
      },
    }),
    {
      name: 'furniture_cart',
      version: 2,
      partialize: (state) => ({
        items:
          state.mode === 'guest' && !state.isMergeCompleted ? state.items : [],
      }),
      migrate: (savedState) => {
        return { items: readSavedItems(savedState) };
      },
      merge: (savedState, currentState) => ({
        ...currentState,
        items: readSavedItems(savedState),
      }),
    },
  ),
);

function subscribeToHydration(callback: () => void) {
  const unsubscribeStart = useCartStore.persist.onHydrate(callback);
  const unsubscribeFinish = useCartStore.persist.onFinishHydration(callback);
  return () => {
    unsubscribeStart();
    unsubscribeFinish();
  };
}
function getHydrationSnapshot() {
  return useCartStore.persist.hasHydrated();
}
function getServerHydrationSnapshot() {
  return false;
}

export function useCartHydrated() {
  return useSyncExternalStore(
    subscribeToHydration,
    getHydrationSnapshot,
    getServerHydrationSnapshot,
  );
}
