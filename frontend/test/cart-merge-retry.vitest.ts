import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

afterEach(() => vi.restoreAllMocks());

describe('add-to-cart results (F-56)', () => {
  it('reports an incomplete account initialization and allows an explicit retry', async () => {
    useCartStore.setState({ items: [], products: {}, status: 'idle' });
    const initial = Promise.withResolvers<{ items: ServerCartItem[] }>();
    vi.mocked(cartApi.get).mockReturnValueOnce(initial.promise);
    const initialization = useCartStore.getState().setMode('authed');

    expect(await useCartStore.getState().addToCart(product)).toEqual({
      status: 'not-ready',
    });
    expect(useCartStore.getState().items).toEqual([]);
    expect(cartApi.add).not.toHaveBeenCalled();

    initial.resolve({ items: [] });
    await initialization;
    expect(cartApi.add).not.toHaveBeenCalled();
    vi.mocked(cartApi.add).mockResolvedValueOnce({
      ...serverItems[0],
      quantity: 1,
    });
    expect(await useCartStore.getState().addToCart(product)).toEqual({
      status: 'added',
      quantity: 1,
    });
    expect(useCartStore.getState().items).toEqual([
      { productId: product.id, quantity: 1 },
    ]);
  });

  it('reports a blocked guest add until hydration completes', async () => {
    const hydration = vi
      .spyOn(useCartStore.persist, 'hasHydrated')
      .mockReturnValue(false);
    expect(await useCartStore.getState().addToCart(product)).toEqual({
      status: 'not-ready',
    });
    expect(useCartStore.getState().items).toEqual(guestItems);
    hydration.mockReturnValue(true);
    expect(await useCartStore.getState().addToCart(product)).toEqual({
      status: 'added',
      quantity: 1,
    });
    expect(useCartStore.getState().items).toEqual([
      { productId: product.id, quantity: 3 },
    ]);
    expect(cartApi.add).not.toHaveBeenCalled();
  });

  it('blocks adds during and after a failed merge, then permits manual retry', async () => {
    const merge = Promise.withResolvers<{ items: ServerCartItem[] }>();
    vi.mocked(cartApi.merge)
      .mockReturnValueOnce(merge.promise)
      .mockResolvedValueOnce({ items: serverItems });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const initialization = useCartStore.getState().setMode('authed');

    expect(await useCartStore.getState().addToCart(product)).toEqual({
      status: 'not-ready',
    });
    merge.reject(new Error('merge failed'));
    await initialization;
    expect(await useCartStore.getState().addToCart(product)).toEqual({
      status: 'not-ready',
    });
    expect(useCartStore.getState().items).toEqual(guestItems);
    expect(savedCartItems()).toEqual(guestItems);
    expect(cartApi.add).not.toHaveBeenCalled();

    await useCartStore.getState().retryMerge();
    expect(cartApi.add).not.toHaveBeenCalled();
    vi.mocked(cartApi.add).mockResolvedValueOnce({
      ...serverItems[0],
      quantity: 3,
    });
    expect(await useCartStore.getState().addToCart(product)).toEqual({
      status: 'added',
      quantity: 1,
    });
    expect(useCartStore.getState().items).toEqual([
      { productId: product.id, quantity: 3 },
    ]);
  });

  it('allows a hydrated idle guest cart and reports only the quantity actually added', async () => {
    useCartStore.setState({ status: 'idle' });
    expect(await useCartStore.getState().addToCart(product, 20)).toEqual({
      status: 'added',
      quantity: 8,
    });
    expect(await useCartStore.getState().addToCart(product)).toEqual({
      status: 'not-added',
    });
    expect(useCartStore.getState().items).toEqual([
      { productId: product.id, quantity: product.stock },
    ]);
    expect(cartApi.add).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid quantity %s without changing the cart',
    async (quantity) => {
      expect(
        await useCartStore.getState().addToCart(product, quantity),
      ).toEqual({ status: 'not-added' });
      expect(useCartStore.getState().items).toEqual(guestItems);
      expect(cartApi.add).not.toHaveBeenCalled();
    },
  );

  it('reports an out-of-stock guest product as not added', async () => {
    const unavailable = { ...product, id: 'unavailable', stock: 0 };
    expect(await useCartStore.getState().addToCart(unavailable)).toEqual({
      status: 'not-added',
    });
    expect(useCartStore.getState().items).toEqual(guestItems);
    expect(cartApi.add).not.toHaveBeenCalled();
  });

  it('uses the server quantity to report partial or unchanged authenticated additions', async () => {
    vi.mocked(cartApi.merge).mockResolvedValueOnce({ items: serverItems });
    await useCartStore.getState().setMode('authed');
    vi.mocked(cartApi.add)
      .mockResolvedValueOnce({ ...serverItems[0], quantity: 3 })
      .mockResolvedValueOnce({ ...serverItems[0], quantity: 3 });
    expect(await useCartStore.getState().addToCart(product, 4)).toEqual({
      status: 'added',
      quantity: 1,
    });
    expect(await useCartStore.getState().addToCart(product, 4)).toEqual({
      status: 'not-added',
    });
    expect(useCartStore.getState().items).toEqual([
      { productId: product.id, quantity: 3 },
    ]);
  });

  it('rethrows API errors and restores the cart', async () => {
    vi.mocked(cartApi.merge).mockResolvedValueOnce({ items: serverItems });
    await useCartStore.getState().setMode('authed');
    vi.mocked(cartApi.add).mockRejectedValueOnce(new Error('add failed'));
    await expect(useCartStore.getState().addToCart(product, 2)).rejects.toThrow(
      'add failed',
    );
    expect(useCartStore.getState().items).toEqual(guestItems);
    expect(useCartStore.getState().products).toEqual({ [product.id]: product });
  });
});

describe('cart merge retry (F-12)', () => {
  it('keeps the latest language when an older guest product request finishes later', async () => {
    let finishOld!: (value: Product) => void;
    vi.mocked(cartApi.getProduct)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishOld = resolve;
          }),
      )
      .mockResolvedValueOnce({ ...product, name: 'Sofa' });
    const older = useCartStore.getState().refreshCart('ky');
    await useCartStore.getState().refreshCart('en');
    finishOld({ ...product, name: 'Эски диван' });
    await older;
    expect(useCartStore.getState().products[product.id]?.name).toBe('Sofa');
    expect(useCartStore.getState().items).toEqual(guestItems);
    expect(cartApi.getProduct).toHaveBeenNthCalledWith(1, product.id, 'ky');
    expect(cartApi.getProduct).toHaveBeenNthCalledWith(2, product.id, 'en');
  });

  it('does not replace a successful locale refresh with an older network error', async () => {
    let rejectOld!: (error: Error) => void;
    vi.mocked(cartApi.getProduct)
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectOld = reject;
          }),
      )
      .mockResolvedValueOnce({ ...product, name: 'Sofa' });
    const older = useCartStore.getState().refreshCart('ru');
    await useCartStore.getState().refreshCart('en');
    rejectOld(new Error('old network error'));
    await older;
    expect(useCartStore.getState().status).toBe('ready');
    expect(useCartStore.getState().products[product.id]?.name).toBe('Sofa');
  });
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
