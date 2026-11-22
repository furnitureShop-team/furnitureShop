import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cartApi, type ServerCartItem } from '@/lib/cartApi';
import { useCartStore } from '@/store/useCartStore';
import type { Product } from '@/types/product';

vi.mock('@/lib/cartApi', () => ({
  cartApi: {
    merge: vi.fn(),
    get: vi.fn(),
    getProduct: vi.fn(),
    add: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    clear: vi.fn(),
  },
}));

const product = {
  id: 'product-1',
  stock: 10,
  price: 100,
} as unknown as Product;

const guestItems = [{ productId: product.id, quantity: 2 }];
const serverItems: ServerCartItem[] = [
  { productId: product.id, quantity: 2, product },
];

function savedCartItems() {
  const saved = localStorage.getItem('furniture_cart');
  return saved ? JSON.parse(saved).state.items : null;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  useCartStore.setState({
    mode: 'guest',
    items: guestItems,
    products: { [product.id]: product },
    status: 'ready',
    isMergeCompleted: false,
    isMergePending: false,
    mergeError: null,
    pendingGuestItems: [],
  });
});

describe('cart merge retry (F-12)', () => {
  it('keeps guest items and authed mode after a merge failure', async () => {
    vi.mocked(cartApi.merge).mockRejectedValueOnce(new Error('network failed'));
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await useCartStore.getState().setMode('authed');
      const state = useCartStore.getState();

      expect(state.mode).toBe('authed');
      expect(state.status).toBe('error');
      expect(state.isMergeCompleted).toBe(false);
      expect(state.isMergePending).toBe(false);
      expect(state.mergeError).toBeTruthy();
      expect(state.pendingGuestItems).toEqual(guestItems);
      expect(savedCartItems()).toEqual(guestItems);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('retries with the same guest snapshot, then clears saved guest items', async () => {
    vi.mocked(cartApi.merge)
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce({ items: serverItems });
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await useCartStore.getState().setMode('authed');
      await useCartStore.getState().retryMerge();
      const state = useCartStore.getState();

      expect(cartApi.merge).toHaveBeenCalledTimes(2);
      expect(cartApi.merge).toHaveBeenNthCalledWith(1, guestItems);
      expect(cartApi.merge).toHaveBeenNthCalledWith(2, guestItems);
      expect(state.mode).toBe('authed');
      expect(state.status).toBe('ready');
      expect(state.isMergeCompleted).toBe(true);
      expect(state.pendingGuestItems).toEqual([]);
      expect(state.items).toEqual(guestItems);
      expect(savedCartItems()).toEqual([]);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('does not launch another merge while the first one is pending', async () => {
    let resolveMerge: (value: { items: ServerCartItem[] }) => void = () => {};
    vi.mocked(cartApi.merge).mockImplementation(
      () =>
        new Promise<{ items: ServerCartItem[] }>((resolve) => {
          resolveMerge = resolve;
        }),
    );

    const firstMerge = useCartStore.getState().setMode('authed');
    await useCartStore.getState().retryMerge();

    expect(cartApi.merge).toHaveBeenCalledTimes(1);
    resolveMerge({ items: serverItems });
    await firstMerge;
    expect(useCartStore.getState().isMergeCompleted).toBe(true);
  });
});
