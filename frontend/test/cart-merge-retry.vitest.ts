import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mocked,
} from 'vitest';
import {
  CartRequestError,
  sessionCartApi,
  type ServerCartItem,
} from '@/lib/cartApi';
import { useAuthStore } from '@/store/useAuthStore';
import type { AuthUser } from '@/types/auth';
import { retryCartHydration, useCartStore } from '@/store/useCartStore';
import type { Product } from '@/types/product';

vi.mock('@/lib/cartApi', () => ({
  CartRequestError: class extends Error {
    constructor(readonly status: number) {
      super('Cart request failed');
    }
  },
  cartApi: { getProduct: vi.fn() },
  sessionCartApi: vi.fn(),
  isUncertainCartError: () => true,
}));

const api = {
  issueKey: vi.fn(async () => 'v2:' + Date.now() + ':' + crypto.randomUUID()),
  merge: vi.fn(),
  receipt: vi.fn(),
  get: vi.fn(),
  add: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  clear: vi.fn(),
} as unknown as Mocked<ReturnType<typeof sessionCartApi>>;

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
  const saved = localStorage.getItem('furniture_guest_cart_v4');
  return saved ? JSON.parse(saved).state.items : null;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  const user = { id: 'cart-owner' } as AuthUser;
  useAuthStore.setState({
    user,
    isInitialized: true,
    wishlistSession: { user, accessToken: 'token' },
  });
  vi.mocked(sessionCartApi).mockReturnValue(api);
  api.get.mockResolvedValue({ items: serverItems });
  useCartStore.setState(useCartStore.getInitialState(), true);
  localStorage.setItem(
    'furniture_guest_cart_v4',
    JSON.stringify({ state: { items: guestItems }, version: 4 }),
  );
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
    vi.mocked(api.merge).mockRejectedValueOnce(new Error('network failed'));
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
      expect(savedCartItems()).toEqual([]);
      expect(
        useCartStore.getState().pendingGuestByAccount['cart-owner'][0].items,
      ).toEqual(guestItems);
    } finally {
      consoleSpy.mockRestore();
    }
  });

  it('retries with the same guest snapshot, then clears saved guest items', async () => {
    vi.mocked(api.merge)
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce({ items: serverItems });
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      await useCartStore.getState().setMode('authed');
      await useCartStore.getState().retryMerge();
      const state = useCartStore.getState();

      expect(api.merge).toHaveBeenCalledTimes(2);
      expect(api.merge).toHaveBeenNthCalledWith(
        1,
        guestItems,
        expect.any(String),
      );
      expect(api.merge).toHaveBeenNthCalledWith(
        2,
        guestItems,
        api.merge.mock.calls[0][1],
      );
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
    vi.mocked(api.merge).mockImplementation(
      () =>
        new Promise<{ items: ServerCartItem[] }>((resolve) => {
          resolveMerge = resolve;
        }),
    );

    const firstMerge = useCartStore.getState().setMode('authed');
    await vi.waitFor(() => expect(api.merge).toHaveBeenCalledTimes(1));
    await useCartStore.getState().retryMerge();

    expect(api.merge).toHaveBeenCalledTimes(1);
    resolveMerge({ items: serverItems });
    await firstMerge;
    expect(useCartStore.getState().isMergeCompleted).toBe(true);
  });
});

it('requires explicit confirmation before reapplying an expired guest merge', async () => {
  api.merge
    .mockRejectedValueOnce(new CartRequestError(410))
    .mockResolvedValueOnce({ items: serverItems });
  const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await useCartStore.getState().setMode('authed');
    const originalKey = api.merge.mock.calls[0][1];
    expect(useCartStore.getState().expiredMergeKey).toBe(originalKey);
    expect(useCartStore.getState().pendingGuestItems).toEqual(guestItems);
    await useCartStore.getState().retryExpiredMerge();
    expect(api.merge.mock.calls[1][0]).toEqual(guestItems);
    expect(api.merge.mock.calls[1][1]).not.toBe(originalKey);
    expect(useCartStore.getState().isMergeCompleted).toBe(true);
    expect(useCartStore.getState().pendingGuestItems).toEqual([]);
  } finally {
    consoleSpy.mockRestore();
  }
});

describe('guest cart ownership regressions', () => {
  it('reads the latest guest snapshot before adding from a stale tab', async () => {
    useAuthStore.setState({
      user: null,
      wishlistSession: null,
      isLoading: false,
    });
    localStorage.setItem(
      'furniture_guest_cart_v4',
      JSON.stringify({ state: { items: [] }, version: 4 }),
    );
    const other = { ...product, id: 'other-product' };
    await useCartStore.getState().addToCart(other);
    expect(useCartStore.getState().items).toEqual([
      { productId: other.id, quantity: 1 },
    ]);
  });
});

describe('legacy guest migration', () => {
  it('quarantines an unowned legacy snapshot until the authenticated destination confirms', async () => {
    localStorage.clear();
    localStorage.setItem(
      'furniture_cart',
      JSON.stringify({ state: { items: guestItems }, version: 2 }),
    );
    useCartStore.setState(useCartStore.getInitialState(), true);
    await useCartStore.persist.rehydrate();
    expect(useCartStore.getState().items).toEqual([]);
    expect(useCartStore.getState().legacyRecoveryPending).toBe(true);
    const intended = useAuthStore.getState().wishlistSession!;
    api.get.mockResolvedValue({ items: [] });
    await useCartStore.getState().setMode('authed');
    expect(api.merge).not.toHaveBeenCalled();

    // The confirmation is bound to the session which displayed it.
    const other = { id: 'other-account' } as AuthUser;
    useAuthStore.setState({
      user: other,
      wishlistSession: { user: other, accessToken: 'other' },
    });
    await useCartStore.getState().setMode('authed');
    await useCartStore.getState().restoreLegacyCart(intended);
    expect(api.merge).not.toHaveBeenCalled();
    expect(useCartStore.getState().legacyRecoveryPending).toBe(true);
    useAuthStore.setState({
      user: null,
      wishlistSession: null,
      isInitialized: true,
      isLoading: false,
    });
    await useCartStore.getState().setMode('guest');
    await useCartStore.getState().restoreLegacyCart(intended);
    expect(savedCartItems()).toEqual([]);

    useAuthStore.setState({ user: intended.user, wishlistSession: intended });
    await useCartStore.getState().setMode('authed');
    api.get.mockResolvedValue({ items: serverItems });
    api.merge.mockResolvedValue({ items: serverItems });
    await useCartStore.getState().restoreLegacyCart(intended);
    expect(api.merge).toHaveBeenCalledExactlyOnceWith(
      guestItems,
      expect.any(String),
    );
    expect(useCartStore.getState().items).toEqual(guestItems);
    expect(useCartStore.getState().legacyRecoveryPending).toBe(false);
    expect(savedCartItems()).toEqual([]);
    expect(
      JSON.parse(localStorage.getItem('furniture_guest_cart_v4')!).state
        .legacyItems,
    ).toEqual([]);
  });

  it('retains quarantine if writing the account claim fails', async () => {
    localStorage.clear();
    localStorage.setItem(
      'furniture_cart',
      JSON.stringify({ state: { items: guestItems }, version: 2 }),
    );
    useCartStore.setState(useCartStore.getInitialState(), true);
    await useCartStore.persist.rehydrate();
    api.get.mockResolvedValue({ items: [] });
    await useCartStore.getState().setMode('authed');
    const original = localStorage.getItem('furniture_guest_cart_v4');
    const session = useAuthStore.getState().wishlistSession!;
    const setItem = Storage.prototype.setItem;
    const quota = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (this: Storage, key, value) {
        if (key === 'furniture_guest_cart_v4')
          throw new DOMException('No storage space', 'QuotaExceededError');
        return setItem.call(this, key, value);
      });
    try {
      await useCartStore.getState().restoreLegacyCart(session);
      expect(localStorage.getItem('furniture_guest_cart_v4')).toBe(original);
      expect(useCartStore.getState().legacyRecoveryPending).toBe(true);
      expect(api.merge).not.toHaveBeenCalled();
      expect(useCartStore.getState().isMergePending).toBe(false);
    } finally {
      quota.mockRestore();
    }
  });

  it('retains the original snapshot on quota failure and exposes retryable hydration', async () => {
    localStorage.clear();
    const original = JSON.stringify({
      state: { items: guestItems },
      version: 2,
    });
    localStorage.setItem('furniture_cart', original);
    useCartStore.setState(useCartStore.getInitialState(), true);
    const originalSetItem = Storage.prototype.setItem;
    const quota = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (this: Storage, key, value) {
        if (key === 'furniture_guest_cart_v4')
          throw new DOMException('No storage space', 'QuotaExceededError');
        return originalSetItem.call(this, key, value);
      });
    try {
      await useCartStore.persist.rehydrate();
      expect(useCartStore.persist.hasHydrated()).toBe(false);
      expect(useCartStore.getState().hydrationError).toBe(true);
      expect(localStorage.getItem('furniture_cart')).toBe(original);
    } finally {
      quota.mockRestore();
    }
    await retryCartHydration();
    expect(useCartStore.persist.hasHydrated()).toBe(true);
    expect(useCartStore.getState().hydrationError).toBe(false);
    expect(useCartStore.getState().legacyRecoveryPending).toBe(true);
    expect(
      JSON.parse(localStorage.getItem('furniture_guest_cart_v4')!).state
        .legacyItems,
    ).toEqual(guestItems);
  });
});
