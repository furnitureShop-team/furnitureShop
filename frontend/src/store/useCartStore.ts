"use client";

import { useSyncExternalStore } from "react";
import { isAxiosError } from "axios";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getProductById } from "@/lib/api";
import type { Product } from "@/types/product";

export interface CartEntry {
  productId: string;
  quantity: number;
}

export interface CartItem extends Product {
  quantity: number;
}

interface CartStore {
  items: CartEntry[];
  products: Record<string, Product>;
  status: "idle" | "loading" | "ready" | "error";

  addToCart: (product: Product, quantity?: number) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  refreshCart: () => Promise<void>;

  getTotalCount: () => number;
  getTotalPrice: () => number;
}

function getStock(product: Product): number {
  return Math.max(0, product.stock);
}

function readSavedItems(savedState: unknown): CartEntry[] {
  if (!savedState || typeof savedState !== "object") return [];

  const savedItems = (savedState as { items?: unknown }).items;
  if (!Array.isArray(savedItems)) return [];

  const quantities = new Map<string, number>();

  for (const value of savedItems) {
    if (!value || typeof value !== "object") continue;

    const item = value as Record<string, unknown>;
    const productId = item.productId ?? item.id;
    const quantity = item.quantity;

    if (
      typeof productId !== "string" ||
      productId.length === 0 ||
      typeof quantity !== "number" ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      continue;
    }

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

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],
      products: {},
      status: "idle",

      addToCart: (product, quantity = 1) => {
        if (!Number.isSafeInteger(quantity) || quantity <= 0) return;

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
            products: {
              ...state.products,
              [product.id]: product,
            },
            items:
              nextQuantity > 0
                ? [
                  ...otherItems,
                  {
                    productId: product.id,
                    quantity: nextQuantity,
                  },
                ]
                : otherItems,
          };
        });
      },

      updateQuantity: (productId, quantity) => {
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
      },

      removeFromCart: (productId) => {
        set((state) => ({
          items: state.items.filter(
            (item) => item.productId !== productId,
          ),
        }));
      },

      clearCart: () => {
        set({ items: [], products: {} });
      },

      refreshCart: async () => {
        // Защита от повторного параллельного запроса.
        if (get().status === "loading") return;

        const productIds = get().items.map((item) => item.productId);

        set({ status: "loading" });

        try {
          const results = await Promise.all(
            productIds.map(async (productId) => {
              try {
                const product = await getProductById(productId);
                return [productId, product] as const;
              } catch (error) {
                if (isAxiosError(error) && error.response?.status === 404) {
                  return [productId, null] as const;
                }

                throw error;
              }
            }),
          );

          set((state) => {
            const products = { ...state.products };

            for (const [productId, product] of results) {
              if (product) {
                products[productId] = product;
              } else {
                delete products[productId];
              }
            }

            const items = state.items.flatMap((item) => {
              const product = products[item.productId];
              if (!product) return [];

              const quantity = Math.min(
                item.quantity,
                getStock(product),
              );

              return quantity > 0 ? [{ ...item, quantity }] : [];
            });

            return { products, items, status: "ready" };
          });
        } catch {
          set({ status: "error" });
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
      name: "furniture_cart",
      version: 1,

      partialize: (state) => ({
        items: state.items.map(({ productId, quantity }) => ({
          productId,
          quantity,
        })),
      }),

      migrate: (savedState) => ({
        items: readSavedItems(savedState),
      }),

      merge: (savedState, currentState) => ({
        ...currentState,
        items: readSavedItems(savedState),
      }),
    },
  ),
);

function subscribeToHydration(callback: () => void) {
  const unsubscribeStart = useCartStore.persist.onHydrate(callback);
  const unsubscribeFinish =
    useCartStore.persist.onFinishHydration(callback);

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