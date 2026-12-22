import { useSyncExternalStore } from 'react';
import { persist } from 'zustand/middleware';
import type { Product } from '@/types/product';
import { create, type StoreApi } from 'zustand';
import { cartApi, type ServerCartItem } from '@/lib/cartApi';

export interface CartEntry {
  productId: string;
  quantity: number;
}

export interface CartItem extends Product {
  quantity: number;
}

export type AddToCartResult =
  | { status: 'added'; quantity: number }
  | { status: 'not-ready' }
  | { status: 'not-added' };

interface CartStore {
  mode: 'guest' | 'authed';
  items: CartEntry[];
  products: Record<string, Product>;
  status: 'idle' | 'loading' | 'ready' | 'error';

  isMergeCompleted: boolean;
  isMergePending: boolean;
  mergeError: string | null;
  pendingGuestItems: CartEntry[];
  retryMerge: () => Promise<void>;

  setMode: (mode: 'guest' | 'authed') => Promise<void>;
  addToCart: (product: Product, quantity?: number) => Promise<AddToCartResult>;
  updateQuantity: (productId: string, quantity: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: (locale?: string) => Promise<void>;

  getTotalCount: () => number;
  getTotalPrice: () => number;
}

export function isCartReadyForAdd(state: CartStore): boolean {
  return (
    !state.isMergePending && (state.mode === 'guest' || state.isMergeCompleted)
  );
}

function getAddResult(
  previous: number,
  next: number,
  requested: number,
): AddToCartResult {
  const quantity = Math.min(next - previous, requested);
  return quantity > 0 ? { status: 'added', quantity } : { status: 'not-added' };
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

function parseServerCart(items: ServerCartItem[]) {
  const products: Record<string, Product> = {};
  const entries: CartEntry[] = items.map((item) => {
    products[item.productId] = item.product;
    return { productId: item.productId, quantity: item.quantity };
  });

  return { items: entries, products };
}

function applyServerCart(
  items: ServerCartItem[],
  set: StoreApi<CartStore>['setState'],
) {
  set({ ...parseServerCart(items), status: 'ready' });
}
let cartModeRevision = 0;
let cartRefreshRevision = 0;

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      mode: 'guest',
      items: [],
      products: {},
      status: 'idle',
      isMergeCompleted: false,
      isMergePending: false,
      mergeError: null,
      pendingGuestItems: [],

      setMode: async (mode) => {
        const state = get();

        if (mode === 'guest') {
          if (state.mode === 'guest') return;

          const pendingItems =
            !state.isMergeCompleted && state.pendingGuestItems.length > 0
              ? state.pendingGuestItems.map(({ productId, quantity }) => ({
                  productId,
                  quantity,
                }))
              : [];

          cartModeRevision += 1;
          set({
            mode: 'guest',
            items: pendingItems,
            products: pendingItems.length > 0 ? state.products : {},
            status: pendingItems.length > 0 ? 'ready' : 'idle',
            isMergeCompleted: false,
            isMergePending: false,
            mergeError: null,
            pendingGuestItems: [],
          });
          return;
        }

        if (state.isMergePending) return;
        if (state.mode === 'authed' && state.isMergeCompleted) return;
        const guestItems =
          state.pendingGuestItems.length > 0
            ? state.pendingGuestItems.map(({ productId, quantity }) => ({
                productId,
                quantity,
              }))
            : state.mode === 'guest'
              ? state.items.map(({ productId, quantity }) => ({
                  productId,
                  quantity,
                }))
              : [];

        const revision = ++cartModeRevision;

        set({
          mode: 'authed',
          status: 'loading',
          isMergePending: true,
          isMergeCompleted: false,
          pendingGuestItems: guestItems,
          mergeError: null,
        });

        try {
          const data =
            guestItems.length > 0
              ? await cartApi.merge(guestItems)
              : await cartApi.get();

          if (revision !== cartModeRevision || get().mode !== 'authed') {
            return;
          }

          set({
            ...parseServerCart(data.items),
            mode: 'authed',
            status: 'ready',
            isMergeCompleted: true,
            isMergePending: false,
            pendingGuestItems: [],
            mergeError: null,
          });
        } catch (error) {
          if (revision !== cartModeRevision || get().mode !== 'authed') {
            return;
          }

          set({
            status: 'error',
            isMergePending: false,
            isMergeCompleted: false,
            mergeError: 'Не удалось объединить корзины. Попробуйте ещё раз.',
          });
          console.error('Cart synchronization failed', error);
        }
      },

      retryMerge: async () => {
        const state = get();
        if (
          state.mode !== 'authed' ||
          state.isMergeCompleted ||
          state.isMergePending
        ) {
          return;
        }

        await get().setMode('authed');
      },

      addToCart: async (product, quantity = 1) => {
        if (!Number.isSafeInteger(quantity) || quantity <= 0) {
          return { status: 'not-added' };
        }
        const state = get();
        if (!useCartStore.persist.hasHydrated() || !isCartReadyForAdd(state)) {
          return { status: 'not-ready' };
        }
        const previousQuantity =
          state.items.find((item) => item.productId === product.id)?.quantity ??
          0;

        if (state.mode === 'guest') {
          const nextQuantity = Math.min(
            previousQuantity + quantity,
            getStock(product),
          );
          set((state) => {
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
          return getAddResult(previousQuantity, nextQuantity, quantity);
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
          return getAddResult(previousQuantity, data.quantity, quantity);
        } catch (e) {
          set({ items: prevItems, products: prevProducts });
          throw e;
        }
      },

      updateQuantity: async (productId, quantity) => {
        if (get().mode === 'authed' && !get().isMergeCompleted) return;

        if (get().mode === 'guest') {
          if (!Number.isSafeInteger(quantity)) return;
          if (quantity <= 0) {
            await get().removeFromCart(productId);
            return;
          }
          const product = get().products[productId];
          if (!product) return;
          const nextQuantity = Math.min(quantity, getStock(product));
          if (nextQuantity === 0) {
            await get().removeFromCart(productId);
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
        if (get().mode === 'authed' && !get().isMergeCompleted) return;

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
        if (get().mode === 'authed' && !get().isMergeCompleted) return;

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

      refreshCart: async (locale = 'ru') => {
        const currentState = get();

        if (currentState.mode === 'authed' && !currentState.isMergeCompleted) {
          return;
        }

        const revision = cartModeRevision;
        const refreshRevision = ++cartRefreshRevision;

        if (currentState.mode === 'authed') {
          set({ status: 'loading' });
          try {
            const data = await cartApi.get();
            if (
              revision !== cartModeRevision ||
              refreshRevision !== cartRefreshRevision ||
              get().mode !== 'authed' ||
              !get().isMergeCompleted
            ) {
              return;
            }
            applyServerCart(data.items, set);
          } catch {
            if (
              revision === cartModeRevision &&
              refreshRevision === cartRefreshRevision &&
              get().mode === 'authed'
            ) {
              set({ status: 'error' });
            }
          }
          return;
        }

        const productIds = currentState.items.map((item) => item.productId);
        set({ status: 'loading' });
        try {
          const results = await Promise.all(
            productIds.map(async (productId) => {
              const product = await cartApi.getProduct(productId, locale);
              return [productId, product] as const;
            }),
          );

          if (
            revision !== cartModeRevision ||
            refreshRevision !== cartRefreshRevision ||
            get().mode !== 'guest'
          )
            return;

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
          if (
            revision === cartModeRevision &&
            refreshRevision === cartRefreshRevision &&
            get().mode === 'guest'
          ) {
            set({ status: 'error' });
          }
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
          state.mode === 'guest'
            ? state.items
            : state.isMergeCompleted
              ? []
              : state.pendingGuestItems,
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
