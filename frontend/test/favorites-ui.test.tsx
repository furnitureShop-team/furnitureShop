import type { AnchorHTMLAttributes } from 'react';
import { renderToString } from 'react-dom/server';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axiosApi from '@/axios';
import axios from 'axios';
import FavoritesPage from '@/app/[locale]/favorites/page';
import { FavoriteToggle } from '@/components/FavoriteToggle';
import { ProductCard } from '@/components/ProductCard';
import { ProductDetails } from '@/components/ProductDetails';
import { getPublicProductById } from '@/lib/cartProductApi';
import en from '@/messages/en.json';
import ky from '@/messages/ky.json';
import ru from '@/messages/ru.json';
import { useAuthStore } from '@/store/useAuthStore';
import { useAccountFavorites } from '@/store/useAccountFavorites';
import { useCartStore } from '@/store/useCartStore';
import {
  FAVORITES_STORAGE_KEY,
  useFavoritesStore,
} from '@/store/useFavoritesStore';
import type { AuthUser } from '@/types/auth';
import type { Product } from '@/types/product';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));
vi.mock('@/lib/cartProductApi', () => ({ getPublicProductById: vi.fn() }));

const chair: Product = {
  id: 'chair',
  name: 'Oak chair',
  slug: 'oak-chair',
  description: null,
  price: '200',
  oldPrice: null,
  currency: 'KGS',
  stock: 2,
  characteristics: null,
  isNew: false,
  isSale: false,
  isHit: false,
  categoryId: 'chairs',
  category: {
    id: 'chairs',
    name: 'Chairs',
    slug: 'chairs',
    image: null,
    segment: 'COMMON',
    parentId: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  images: [],
};
const messages = { en, ru, ky };
const account = { id: 'customer', role: 'USER' } as AuthUser;
const lookup = vi.mocked(getPublicProductById);

function localized(
  children: React.ReactNode,
  locale: keyof typeof messages = 'en',
) {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages[locale]}
      timeZone="UTC"
    >
      {children}
    </NextIntlClientProvider>
  );
}

function openFavorites(...productIds: string[]) {
  useFavoritesStore.setState({ productIds });
  return render(localized(<FavoritesPage />));
}

async function addButton() {
  return screen.findByRole<HTMLButtonElement>('button', {
    name: en.Product.addToCart,
  });
}

beforeEach(() => {
  useAuthStore.setState({
    user: null,
    wishlistSession: null,
    isInitialized: true,
  });
  useCartStore.setState(useCartStore.getInitialState(), true);
  useFavoritesStore.setState({
    productIds: [],
    mergeOwners: undefined,
    mergeDeadlines: undefined,
  });
  lookup.mockReset().mockResolvedValue(chair);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

function wishlistPage(products: Product[], path: string) {
  const query = new URL(path, 'http://localhost').searchParams;
  const page = Number(query.get('page'));
  const limit = Number(query.get('limit'));
  return Response.json({
    data: products.slice((page - 1) * limit, page * limit),
    page,
    limit,
    total: products.length,
    totalPages: Math.ceil(products.length / limit),
  });
}

function signInForWishlist(user: AuthUser, accessToken: string) {
  act(() =>
    useAuthStore.setState({
      user,
      accessToken,
      wishlistSession: { user, accessToken },
    }),
  );
}

function accountCartFixture() {
  signInForWishlist(account, 'account-a');
  const session = useAuthStore.getState().wishlistSession!;
  let serverItems: { productId: string; quantity: number; product: Product }[] =
    [];
  const add = vi.fn(async () =>
    Response.json({
      productId: chair.id,
      quantity: 1,
      addedQuantity: 1,
      product: chair,
    }),
  );
  const read = vi.fn(async () => Response.json({ items: serverItems }));
  const fetch = vi.fn(async (path: string, init: RequestInit) => {
    expect(new Headers(init.headers).get('authorization')).toBe(
      'Bearer account-a',
    );
    expect(init.credentials).toBe('omit');
    if (path === '/api/cart/v2/key')
      return Response.json({
        key: 'v2:' + Date.now() + ':' + crypto.randomUUID(),
      });
    if (path === '/api/cart/v2') return read();
    if (path === '/api/cart/v2/merge') {
      const response = await read();
      if (response.ok) serverItems = (await response.clone().json()).items;
      return response;
    }
    if (path === '/api/cart/v2/items') {
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({
        productId: chair.id,
        quantity: 1,
      });
      const response = await add();
      if (response.ok) {
        const item = await response.clone().json();
        serverItems = [item];
      }
      return response;
    }
    return wishlistPage([chair], path);
  });
  vi.stubGlobal('fetch', fetch);
  return { session, add, read, fetch };
}

it('retains a failed guest merge for its original account across session replacement', async () => {
  const { session, fetch, read } = accountCartFixture();
  const guestItems = [{ productId: chair.id, quantity: 1 }];
  localStorage.setItem(
    'furniture_guest_cart_v4',
    JSON.stringify({ state: { items: guestItems }, version: 4 }),
  );
  useCartStore.setState({ items: guestItems });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  read.mockResolvedValueOnce(Response.json({}, { status: 503 }));
  await useCartStore.getState().setMode('authed', session);
  expect(useCartStore.getState().pendingGuestItems).toEqual(guestItems);

  // A different tab can overwrite the root cart snapshot. The account-owned
  // merge record must survive the overwrite and a new store hydration.
  await useCartStore.getState().setMode('guest');
  useCartStore.setState(useCartStore.getInitialState(), true);
  localStorage.setItem(
    'furniture_guest_cart_v4',
    JSON.stringify({ state: { items: [] }, version: 4 }),
  );
  await useCartStore.persist.rehydrate();

  const other = { ...account, id: 'other' };
  const requests: string[] = [];
  let merged = false;
  fetch.mockImplementation(async (path, init) => {
    const bearer = new Headers(init.headers).get('authorization');
    requests.push(`${bearer} ${path}`);
    if (path.endsWith('/merge')) merged = true;
    return Response.json({
      items:
        merged && bearer === 'Bearer account-a-new'
          ? [{ ...guestItems[0], product: chair }]
          : [],
    });
  });
  signInForWishlist(other, 'account-b');
  await useCartStore
    .getState()
    .setMode('authed', useAuthStore.getState().wishlistSession!);
  expect(useCartStore.getState().items).toEqual([]);
  signInForWishlist(account, 'account-a-new');
  await useCartStore
    .getState()
    .setMode('authed', useAuthStore.getState().wishlistSession!);
  expect(requests).toEqual([
    'Bearer account-b /api/cart/v2',
    'Bearer account-a-new /api/cart/v2/merge',
    'Bearer account-a-new /api/cart/v2',
  ]);
  expect(useCartStore.getState().items).toEqual(guestItems);
});

it('does not apply a late ordinary cart addition to the replacement account', async () => {
  const { session, fetch, add } = accountCartFixture();
  await useCartStore.getState().setMode('authed', session);
  const response = Promise.withResolvers<Response>();
  add.mockReturnValueOnce(response.promise);
  const adding = useCartStore.getState().addToCart(chair);
  const settled = adding.catch(() => undefined);
  await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
  fetch.mockImplementation(async () => Response.json({ items: [] }));
  signInForWishlist({ ...account, id: 'other' }, 'account-b');
  await useCartStore
    .getState()
    .setMode('authed', useAuthStore.getState().wishlistSession!);
  response.resolve(
    Response.json({
      productId: chair.id,
      quantity: 1,
      addedQuantity: 1,
      product: chair,
    }),
  );
  await settled;
  expect(useCartStore.getState().items).toEqual([]);
});

it('adds to the initialized account cart once and keeps the favorite', async () => {
  const { session, add } = accountCartFixture();
  await useCartStore.getState().setMode('authed', session);
  // A shared refresh can replace the global token while the captured login remains valid.
  useAuthStore.getState().updateToken('unrelated-refresh-token');
  let resolve!: (response: Response) => void;
  add.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  render(localized(<FavoritesPage />));
  const button = await addButton();
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
  expect(button.disabled).toBe(true);
  await act(async () =>
    resolve(
      Response.json({
        productId: chair.id,
        quantity: 1,
        addedQuantity: 1,
        product: chair,
      }),
    ),
  );
  await screen.findByText(en.Favorites.addedToCart);
  expect(useCartStore.getState().items).toEqual([
    { productId: chair.id, quantity: 1 },
  ]);
  expect(screen.getByRole('heading', { name: chair.name })).toBeTruthy();
  expect(
    screen.getByRole('button', {
      name: en.Favorites.removeNamed.replace('{name}', chair.name),
    }),
  ).toBeTruthy();
});

it('waits for account cart initialization and rejects fresh out-of-stock items', async () => {
  const { session, add, read } = accountCartFixture();
  localStorage.setItem(
    'furniture_guest_cart_v4',
    JSON.stringify({
      state: { items: [{ productId: chair.id, quantity: 1 }] },
      version: 4,
    }),
  );
  useCartStore.setState({ items: [{ productId: chair.id, quantity: 1 }] });
  let resolve!: (response: Response) => void;
  read.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const initializing = useCartStore.getState().setMode('authed', session);
  render(localized(<FavoritesPage />));
  const button = await addButton();
  expect(button.disabled).toBe(true);
  await act(async () => {
    resolve(
      Response.json({
        items: [{ productId: chair.id, quantity: 1, product: chair }],
      }),
    );
    await initializing;
  });
  expect(button.disabled).toBe(false);
  lookup.mockResolvedValueOnce({ ...chair, stock: 0 });
  fireEvent.click(button);
  await screen.findByRole('button', { name: en.Product.outOfStock });
  expect(add).not.toHaveBeenCalled();
  expect(screen.getByRole('heading', { name: chair.name })).toBeTruthy();
});

it('checks current server quantity after stock validation and blocks a full cart', async () => {
  const { session, add, read } = accountCartFixture();
  await useCartStore.getState().setMode('authed', session);
  read.mockResolvedValueOnce(
    Response.json({
      items: [{ productId: chair.id, quantity: 2, product: chair }],
    }),
  );
  render(localized(<FavoritesPage />));
  fireEvent.click(await addButton());
  await screen.findByRole('button', { name: en.Product.outOfStock });
  expect(add).not.toHaveBeenCalled();
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
  expect(screen.getByRole('heading', { name: chair.name })).toBeTruthy();
});

it('does not submit an account add before cart hydration', async () => {
  const { session, add } = accountCartFixture();
  await useCartStore.getState().setMode('authed', session);
  vi.spyOn(useCartStore.persist, 'hasHydrated').mockReturnValue(false);
  render(localized(<FavoritesPage />));
  const button = await addButton();
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(add).not.toHaveBeenCalled();
});

it('ignores a completed account add after logout without changing the guest cart', async () => {
  const { session, add } = accountCartFixture();
  await useCartStore.getState().setMode('authed', session);
  let resolve!: (response: Response) => void;
  add.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  render(localized(<FavoritesPage />));
  fireEvent.click(await addButton());
  await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
  vi.spyOn(axiosApi, 'post').mockResolvedValueOnce({ data: { success: true } });
  await act(async () => useAuthStore.getState().logout());
  await act(async () =>
    resolve(
      Response.json({
        productId: chair.id,
        quantity: 1,
        addedQuantity: 1,
        product: chair,
      }),
    ),
  );
  expect(useCartStore.getState().mode).toBe('guest');
  expect(useCartStore.getState().items).toEqual([]);
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
});

it('preserves a receipt when the versioned API is unavailable without falling back to the legacy endpoint', async () => {
  const { session, add, fetch } = accountCartFixture();
  await useCartStore.getState().setMode('authed', session);
  add.mockImplementation(async () =>
    Response.json({ message: 'Cannot POST /cart/v2/items' }, { status: 404 }),
  );
  render(localized(<FavoritesPage />));
  fireEvent.click(await addButton());
  await screen.findByText(en.Favorites.addToCartUncertain);
  expect(add).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls.some(([path]) => path === '/api/cart/items')).toBe(
    false,
  );
  expect(
    useCartStore.getState().pendingMutations[session.user.id],
  ).toBeDefined();
});

it.each([401, 500])(
  'reports account cart API failure %i after a bounded session-bound retry',
  async (status) => {
    const { session, add, fetch } = accountCartFixture();
    await useCartStore.getState().setMode('authed', session);
    if (status === 401)
      vi.spyOn(axios, 'post').mockResolvedValueOnce({
        data: { user: account, accessToken: 'account-a' },
      });
    add.mockImplementation(async () => Response.json({}, { status }));
    render(localized(<FavoritesPage />));
    fireEvent.click(await addButton());
    await screen.findByText(en.Favorites.addToCartUncertain);
    expect(add).toHaveBeenCalledTimes(2);
    const keys = fetch.mock.calls
      .filter(([path]) => path === '/api/cart/v2/items')
      .map(([, init]) => new Headers(init.headers).get('idempotency-key'));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(useCartStore.getState().items).toEqual([]);
    expect(screen.getByRole('heading', { name: chair.name })).toBeTruthy();
    if (status === 500) {
      add.mockResolvedValueOnce(
        Response.json({
          productId: chair.id,
          quantity: 1,
          addedQuantity: 1,
          product: chair,
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: en.Favorites.retry }));
      await screen.findByText(en.Favorites.addedToCart);
      const retryKeys = fetch.mock.calls
        .filter(([path]) => path === '/api/cart/v2/items')
        .map(([, init]) => new Headers(init.headers).get('idempotency-key'));
      expect(retryKeys).toEqual([keys[0], keys[0], keys[0]]);
      expect(useCartStore.getState().items).toEqual([
        { productId: chair.id, quantity: 1 },
      ]);
    }
  },
);

it.each([true, false])(
  'ignores a late account mutation after switching sessions (success=%s)',
  async (success) => {
    const { session, add, fetch } = accountCartFixture();
    await useCartStore.getState().setMode('authed', session);
    let resolve!: (response: Response) => void;
    add.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    render(localized(<FavoritesPage />));
    fireEvent.click(await addButton());
    await waitFor(() => expect(add).toHaveBeenCalledTimes(1));
    const other = { ...account, id: 'other' };
    fetch.mockImplementation(async (path, init) => {
      expect(new Headers(init.headers).get('authorization')).toBe(
        'Bearer account-b',
      );
      if (path === '/api/cart/v2/key')
        return Response.json({
          key: 'v2:' + Date.now() + ':' + crypto.randomUUID(),
        });
      if (path === '/api/cart/v2')
        return Response.json({
          items: [
            {
              productId: 'other',
              quantity: 3,
              product: { ...chair, id: 'other' },
            },
          ],
        });
      return wishlistPage([], path);
    });
    signInForWishlist(other, 'account-b');
    await act(async () =>
      useCartStore
        .getState()
        .setMode('authed', useAuthStore.getState().wishlistSession!),
    );
    await act(async () =>
      resolve(
        success
          ? Response.json({
              productId: chair.id,
              quantity: 1,
              addedQuantity: 1,
              product: chair,
            })
          : Response.json({}, { status: 401 }),
      ),
    );
    expect(useCartStore.getState().items).toEqual([
      { productId: 'other', quantity: 3 },
    ]);
    expect(add).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
    expect(screen.queryByText(en.Favorites.addToCartError)).toBeNull();
  },
);

function mockFavoritesLocks() {
  const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: async (_key: string, task: () => unknown) => task() },
  });
  return () => {
    if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks);
    else Reflect.deleteProperty(navigator, 'locks');
  };
}

it('batches guest merge, reconciles confirmed IDs across pages, and retries pending IDs', async () => {
  const ids = Array.from(
    { length: 103 },
    (_, index) => `123e4567-e89b-42d3-a456-${String(index).padStart(12, '0')}`,
  );
  const confirmed = ids.slice(0, 26).map((id, i) => ({
    ...chair,
    id,
    name: `Account favorite ${i + 1}`,
  }));
  const batches: string[][] = [];
  const pages: string[] = [];
  const pending = { ...chair, id: ids[26] };
  const restoreLocks = mockFavoritesLocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      expect(new Headers(init.headers).get('authorization')).toBe(
        'Bearer account-a',
      );
      if (init.method === 'POST') {
        const { productIds } = JSON.parse(String(init.body)) as {
          productIds: string[];
        };
        batches.push(productIds);
        return Response.json(
          { added: 0 },
          { status: batches.length === 2 ? 503 : 200 },
        );
      }
      if (init.method === 'PUT') {
        confirmed.push(pending);
        return Response.json({ productId: pending.id });
      }
      pages.push(path);
      return wishlistPage(confirmed, path);
    }),
  );

  try {
    signInForWishlist(account, 'account-a');
    useFavoritesStore.setState({ productIds: ids });
    render(
      localized(
        <>
          <FavoriteToggle productId={pending.id} productName={pending.name} />
          <FavoritesPage />
        </>,
      ),
    );
    expect((await screen.findByRole('alert')).textContent).toBe(
      en.Favorites.mergeError,
    );
    expect(batches.map((batch) => batch.length)).toEqual([100, 3]);
    expect(pages).toEqual(['/api/wishlist?page=1&limit=100&locale=en']);
    expect(useFavoritesStore.getState().productIds).toEqual(ids.slice(26));

    fireEvent.click(
      screen.getByRole('button', { name: en.Favorites.nextPage }),
    );
    expect(
      screen.getByRole('heading', { name: 'Account favorite 26' }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: en.Favorites.retry }));
    await waitFor(() => expect(batches[2]).toEqual(ids.slice(26)));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(useFavoritesStore.getState().productIds).toEqual(ids.slice(26));
    const toggle = screen.getByRole('button', {
      name: en.Favorites.toggle.replace('{name}', pending.name),
    });
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(toggle.getAttribute('aria-pressed')).toBe('true'),
    );
    expect(useFavoritesStore.getState().productIds).toEqual(ids.slice(27));
    expect(pages).toHaveLength(3);
  } finally {
    restoreLocks();
  }
});

it.each([
  ['Wishlist merge deadline is outside the allowed window', true],
  ['Foreign key constraint violation', false],
])(
  'only rolls back the current deadline for a definitive conflict (%s)',
  async (message, definitive) => {
    const ids = [
      '123e4567-e89b-42d3-a456-000000000001',
      '123e4567-e89b-42d3-a456-000000000002',
    ];
    const olderKey = `${account.id}:${ids[0]}`;
    const newKey = `${account.id}:${ids[1]}`;
    const olderDeadline = Date.now() + 5_000;
    const restoreLocks = mockFavoritesLocks();
    let attemptedDeadline: number | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init: RequestInit) => {
        if (init.method === 'POST') {
          attemptedDeadline = JSON.parse(String(init.body)).deadline;
          return Response.json({ message }, { status: 409 });
        }
        return wishlistPage([], path);
      }),
    );

    try {
      signInForWishlist(account, 'account-a');
      useFavoritesStore.setState({
        productIds: ids,
        mergeDeadlines: { [olderKey]: olderDeadline },
      });
      render(localized(<FavoritesPage />));
      expect((await screen.findByRole('alert')).textContent).toBe(
        en.Favorites.mergeError,
      );
      expect(attemptedDeadline).toBeGreaterThan(olderDeadline);
      const { state } = JSON.parse(
        localStorage.getItem(FAVORITES_STORAGE_KEY)!,
      );
      expect(state.productIds).toEqual(ids);
      expect(state.mergeOwners).toEqual({
        [ids[0]]: account.id,
        [ids[1]]: account.id,
      });
      expect(state.mergeDeadlines).toEqual(
        definitive
          ? { [olderKey]: olderDeadline }
          : { [olderKey]: attemptedDeadline, [newKey]: attemptedDeadline },
      );
    } finally {
      restoreLocks();
    }
  },
);

it('keeps a delayed write on its original bearer and ignores its response after an account switch', async () => {
  const north = { ...chair, id: 'north', name: 'North chair' };
  const south = { ...chair, id: 'south', name: 'South chair' };
  let finishWrite: ((response: Response) => void) | undefined;
  let signal: AbortSignal | null | undefined;
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string, init: RequestInit) => {
      const bearer = new Headers(init.headers).get('authorization');
      calls.push(`${init.method} ${path} ${bearer}`);
      if (init.method === 'DELETE') {
        expect(init.credentials).toBe('omit');
        signal = init.signal;
        return new Promise<Response>((resolve) => {
          finishWrite = resolve;
        });
      }
      return Promise.resolve(
        wishlistPage(bearer === 'Bearer account-a' ? [north] : [south], path),
      );
    }),
  );

  signInForWishlist(account, 'account-a');
  openFavorites();
  await screen.findByRole('heading', { name: north.name });
  act(() => useAuthStore.getState().updateToken('unrelated-refresh-token'));
  fireEvent.click(
    screen.getByRole('button', {
      name: en.Favorites.removeNamed.replace('{name}', north.name),
    }),
  );
  expect(calls.at(-1)).toBe('DELETE /api/wishlist/north Bearer account-a');

  signInForWishlist({ ...account, id: 'other-account' }, 'account-b');
  expect(signal?.aborted).toBe(true);
  await screen.findByRole('heading', { name: south.name });
  await act(async () => finishWrite?.(Response.json({ success: true })));
  expect(screen.queryByRole('heading', { name: north.name })).toBeNull();
  expect(screen.getByRole('heading', { name: south.name })).toBeTruthy();
  expect(calls.filter((call) => call.startsWith('DELETE'))).toHaveLength(1);
});

it('renders resolved pages and the count while honoring Retry-After and keeping unresolved membership unknown', async () => {
  const products = Array.from({ length: 101 }, (_, i) => ({
    ...chair,
    id: `favorite-${i + 1}`,
    name: `Favorite ${i + 1}`,
  }));
  let secondPage = 0;
  let rateLimitedAt = 0;
  let resumedAt = 0;
  const methods: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit) => {
      methods.push(String(init.method));
      if (init.method === 'DELETE') return Response.json({ success: true });
      if (path.includes('page=2')) {
        if (++secondPage === 1) {
          rateLimitedAt = Date.now();
          return Response.json(
            {},
            { status: 429, headers: { 'Retry-After': '1' } },
          );
        }
        resumedAt = Date.now();
      }
      return wishlistPage(products, path);
    }),
  );
  function Counter() {
    const favorites = useAccountFavorites(true);
    return <output aria-label="Wishlist count">{favorites.total}</output>;
  }

  signInForWishlist(account, 'account-a');
  render(
    localized(
      <>
        <Counter />
        <FavoriteToggle
          productId={products[100].id}
          productName={products[100].name}
        />
        <FavoritesPage />
      </>,
    ),
  );
  await screen.findByText(en.Favorites.rateLimited);
  expect(screen.getByRole('heading', { name: /^Favorite 1$/ })).toBeTruthy();
  expect(screen.getByLabelText('Wishlist count').textContent).toBe('101');
  const toggle = screen.getByRole<HTMLButtonElement>('button', {
    name: en.Favorites.toggle.replace('{name}', products[100].name),
  });
  expect(toggle.disabled).toBe(true);
  expect(toggle.getAttribute('aria-pressed')).toBeNull();
  expect(secondPage).toBe(1);
  await waitFor(
    () => expect(toggle.getAttribute('aria-pressed')).toBe('true'),
    { timeout: 3000 },
  );
  expect(resumedAt - rateLimitedAt).toBeGreaterThanOrEqual(1000);
  fireEvent.click(toggle);
  await waitFor(() =>
    expect(screen.getByLabelText('Wishlist count').textContent).toBe('100'),
  );
  expect(methods).toEqual(['GET', 'GET', 'GET', 'DELETE']);
});

it('shows an expired favorites session without replaying a rejected mutation', async () => {
  const fetchWishlist = vi.fn(async (path: string, init: RequestInit) =>
    init.method === 'DELETE'
      ? Response.json({}, { status: 401 })
      : wishlistPage([chair], path),
  );
  vi.stubGlobal('fetch', fetchWishlist);
  signInForWishlist(account, 'account-a');
  openFavorites();
  const remove = await screen.findByRole('button', {
    name: en.Favorites.removeNamed.replace('{name}', chair.name),
  });
  fireEvent.click(remove);
  expect((await screen.findByRole('alert')).textContent).toBe(
    en.Favorites.sessionExpired,
  );
  expect(fetchWishlist.mock.calls.map(([path]) => path)).toEqual([
    '/api/wishlist?page=1&limit=100&locale=en',
    '/api/wishlist/chair',
  ]);
});

it('holds an interrupted guest merge for its original account across logout', async () => {
  const item = { ...chair, id: '123e4567-e89b-42d3-a456-000000000001' };
  const restoreLocks = mockFavoritesLocks();
  const merges: Array<{
    bearer: string | null;
    signal: AbortSignal | null | undefined;
  }> = [];
  let finishMerge: ((response: Response) => void) | undefined;
  let finishLogout: (() => void) | undefined;
  vi.spyOn(axiosApi, 'post').mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishLogout = () => resolve({ data: { success: true } });
      }),
  );
  vi.stubGlobal(
    'fetch',
    vi.fn((path: string, init: RequestInit) => {
      const bearer = new Headers(init.headers).get('authorization');
      if (init.method === 'POST') {
        merges.push({ bearer, signal: init.signal });
        if (merges.length === 1) {
          return new Promise<Response>((resolve) => {
            finishMerge = resolve;
          });
        }
        return Promise.resolve(Response.json({ added: 0 }));
      }
      return Promise.resolve(
        wishlistPage(bearer === 'Bearer account-a-new' ? [item] : [], path),
      );
    }),
  );

  try {
    signInForWishlist(account, 'account-a');
    openFavorites(item.id);
    await waitFor(() => expect(merges).toHaveLength(1));
    let logout: Promise<void> | undefined;
    act(() => {
      logout = useAuthStore.getState().logout();
    });
    expect(merges[0].signal?.aborted).toBe(true);
    expect(useFavoritesStore.getState().productIds).toEqual([item.id]);
    await waitFor(() => expect(finishLogout).toBeDefined());
    await act(async () => {
      finishLogout?.();
      await logout;
    });

    signInForWishlist({ ...account, id: 'other-account' }, 'account-b');
    expect(await screen.findByText(en.Favorites.empty)).toBeTruthy();
    await act(async () => finishMerge?.(Response.json({ added: 1 })));
    expect(merges.map(({ bearer }) => bearer)).toEqual(['Bearer account-a']);
    expect(useFavoritesStore.getState().productIds).toEqual([item.id]);

    signInForWishlist({ ...account }, 'account-a-new');
    await screen.findByRole('heading', { name: item.name });
    expect(merges.map(({ bearer }) => bearer)).toEqual([
      'Bearer account-a',
      'Bearer account-a-new',
    ]);
    expect(useFavoritesStore.getState().productIds).toEqual([]);
  } finally {
    restoreLocks();
  }
});

it('synchronizes ProductCard and ProductDetails without navigating, even at zero stock', () => {
  const product = { ...chair, stock: 0 };
  render(
    localized(
      <>
        <ProductCard product={product} />
        <ProductDetails product={product} />
      </>,
    ),
  );
  const [card, details] = screen.getAllByRole('button', {
    name: 'Favorite Oak chair',
  });
  expect(card.closest('a')).toBeNull();
  expect(details.closest('a')).toBeNull();
  fireEvent.click(card);
  expect(card.getAttribute('aria-pressed')).toBe('true');
  expect(details.getAttribute('aria-pressed')).toBe('true');
  expect(useCartStore.getState().items).toEqual([]);
  fireEvent.click(details);
  expect(card.getAttribute('aria-pressed')).toBe('false');
  expect(details.getAttribute('aria-pressed')).toBe('false');
});

it('prerenders a neutral toggle and loading state even if storage already contains a favorite', () => {
  useFavoritesStore.getState().toggle(chair.id);
  const html = renderToString(
    localized(
      <>
        <FavoriteToggle productId={chair.id} productName={chair.name} />
        <FavoritesPage />
      </>,
    ),
  );
  const view = document.createElement('div');
  view.innerHTML = html;
  expect(within(view).getByRole('button').getAttribute('aria-pressed')).toBe(
    'false',
  );
  expect(within(view).getByRole<HTMLButtonElement>('button').disabled).toBe(
    true,
  );
  expect(within(view).getByRole('status').textContent).toBe(
    en.Favorites.loading,
  );
});

it.each(['en', 'ru', 'ky'] as const)(
  'renders the localized empty state in %s',
  (locale) => {
    const copy = messages[locale].Favorites;
    render(localized(<FavoritesPage />, locale));
    expect(screen.getByRole('heading', { name: copy.title })).toBeTruthy();
    expect(screen.getByText(copy.empty)).toBeTruthy();
    expect(
      screen
        .getByRole('link', { name: copy.browseCatalog })
        .getAttribute('href'),
    ).toBe('/catalog');
    expect(lookup).not.toHaveBeenCalled();
  },
);

it('masks guest favorites while auth is initializing and in a signed-in session', async () => {
  useAuthStore.setState({ isInitialized: false });
  useFavoritesStore.setState({ productIds: [chair.id] });
  render(
    localized(
      <>
        <FavoriteToggle productId={chair.id} productName={chair.name} />
        <FavoritesPage />
      </>,
    ),
  );
  const heart = screen.getByRole<HTMLButtonElement>('button', {
    name: 'Favorite Oak chair',
  });
  expect(heart.disabled).toBe(true);
  expect(screen.getByText(en.Favorites.loading)).toBeTruthy();
  expect(lookup).not.toHaveBeenCalled();
  act(() => useAuthStore.setState({ isInitialized: true, user: account }));
  expect(screen.getByText(en.Favorites.accountUnavailable)).toBeTruthy();
  expect(heart.getAttribute('aria-pressed')).toBeNull();
  expect(heart.disabled).toBe(true);
  fireEvent.click(heart);
  expect(lookup).not.toHaveBeenCalled();
  expect(
    JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY)!).state.productIds,
  ).toEqual([chair.id]);

  act(() => useAuthStore.setState({ user: null }));
  await screen.findByRole('heading', { name: chair.name });
  expect(heart.getAttribute('aria-pressed')).toBe('true');
});

it('keeps unavailable products removable alongside available products', async () => {
  lookup.mockImplementation(async (id) => (id === chair.id ? chair : null));
  openFavorites(chair.id, 'missing');
  expect(await screen.findByText(en.Favorites.unavailable)).toBeTruthy();
  expect(
    (await screen.findByRole('link', { name: /Oak chair/ })).getAttribute(
      'href',
    ),
  ).toBe('/catalog/chair');
  expect(await addButton()).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: en.Favorites.remove }));
  expect(useFavoritesStore.getState().productIds).toEqual([chair.id]);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Remove Oak chair from favorites',
    }),
  );
  expect(screen.getByText(en.Favorites.empty)).toBeTruthy();
});

it('retries product lookup after a transient failure and preserves the saved ID', async () => {
  lookup.mockRejectedValueOnce(new Error('temporarily offline'));
  openFavorites(chair.id);
  expect((await screen.findByRole('alert')).textContent).toBe(
    en.Favorites.loadError,
  );
  expect(useFavoritesStore.getState().productIds).toEqual([chair.id]);
  fireEvent.click(screen.getByRole('button', { name: en.Favorites.retry }));
  await screen.findByRole('heading', { name: chair.name });
  expect(screen.queryByRole('alert')).toBeNull();
});

it('bounds lookups and ignores obsolete results after membership, locale and account changes', async () => {
  const requests: Array<{
    id: string;
    locale: string;
    signal: AbortSignal;
    resolve: (value: Product) => void;
  }> = [];
  lookup.mockImplementation(
    (id, locale, signal) =>
      new Promise((resolve) => requests.push({ id, locale, signal, resolve })),
  );
  const view = openFavorites('chair', 'table', 'lamp', 'bed', 'sofa');
  expect(requests).toHaveLength(4);

  act(() => useFavoritesStore.setState({ productIds: ['chair'] }));
  expect(requests[0].signal.aborted).toBe(false);
  expect(requests.slice(1, 4).every(({ signal }) => signal.aborted)).toBe(true);
  expect(requests).toHaveLength(4);

  view.rerender(localized(<FavoritesPage />, 'ky'));
  expect(requests[0].signal.aborted).toBe(true);
  expect(requests[4]).toMatchObject({ id: 'chair', locale: 'ky' });
  await act(async () => {
    for (const { resolve } of requests.slice(0, 4)) resolve(chair);
  });
  expect(screen.queryByRole('heading', { name: chair.name })).toBeNull();

  act(() => useAuthStore.setState({ user: account }));
  expect(requests[4].signal.aborted).toBe(true);
  await act(async () => requests[4].resolve(chair));
  expect(screen.getByText(ky.Favorites.accountUnavailable)).toBeTruthy();
  expect(screen.queryByRole('heading', { name: chair.name })).toBeNull();
});

it.each([0, 2])(
  'disables adding when the remaining stock is zero (stock %s)',
  async (stock) => {
    lookup.mockResolvedValue({ ...chair, stock });
    useCartStore.setState({
      items: stock ? [{ productId: chair.id, quantity: stock }] : [],
    });
    openFavorites(chair.id);
    const button = await screen.findByRole<HTMLButtonElement>('button', {
      name: en.Product.outOfStock,
    });
    expect(button.disabled).toBe(true);
    expect(lookup).toHaveBeenCalledTimes(1);
  },
);

it('blocks cart writes before cart hydration and while authenticated cart state is still pending', async () => {
  const hydrated = vi
    .spyOn(useCartStore.persist, 'hasHydrated')
    .mockReturnValue(false);
  const view = openFavorites(chair.id);
  expect((await addButton()).disabled).toBe(true);
  hydrated.mockReturnValue(true);
  act(() => useCartStore.setState({ mode: 'authed', isMergeCompleted: false }));
  view.rerender(localized(<FavoritesPage />));
  expect((await addButton()).disabled).toBe(true);
  act(() => useCartStore.setState({ mode: 'guest' }));
  expect((await addButton()).disabled).toBe(false);
});

it('checks fresh stock and submits one add while leaving the favorite saved', async () => {
  localStorage.setItem(
    'furniture_guest_cart_v4',
    JSON.stringify({
      state: { items: [{ productId: chair.id, quantity: 1 }] },
      version: 4,
    }),
  );
  useCartStore.setState({ items: [{ productId: chair.id, quantity: 1 }] });
  let finish!: (value: Product) => void;
  lookup.mockResolvedValueOnce(chair).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  openFavorites(chair.id);
  const button = await addButton();
  fireEvent.click(button);
  fireEvent.click(button);
  expect(button.disabled).toBe(true);
  expect(lookup).toHaveBeenCalledTimes(2);

  await act(async () => finish(chair));
  await screen.findByText(en.Favorites.addedToCart);
  expect(useCartStore.getState().items).toEqual([
    { productId: chair.id, quantity: 2 },
  ]);
  expect(useFavoritesStore.getState().productIds).toEqual([chair.id]);
});

it('uses cart quantity at the end of stock validation and does not add after availability drops', async () => {
  lookup
    .mockResolvedValueOnce(chair)
    .mockResolvedValueOnce({ ...chair, stock: 1 });
  localStorage.setItem(
    'furniture_guest_cart_v4',
    JSON.stringify({
      state: { items: [{ productId: chair.id, quantity: 1 }] },
      version: 4,
    }),
  );
  useCartStore.setState({ items: [{ productId: chair.id, quantity: 1 }] });
  openFavorites(chair.id);
  fireEvent.click(await addButton());
  await screen.findByRole('button', { name: en.Product.outOfStock });
  expect(useCartStore.getState().items[0].quantity).toBe(1);
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
});

it('reports an add failure when the cart store skips the operation', async () => {
  useCartStore.setState({ addToCart: vi.fn().mockResolvedValue(undefined) });
  openFavorites(chair.id);
  fireEvent.click(await addButton());
  await waitFor(() =>
    expect(screen.getByRole('alert').textContent).toBe(
      en.Favorites.addToCartError,
    ),
  );
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
  expect(useFavoritesStore.getState().productIds).toEqual([chair.id]);
});

it('discards a removed lookup even when the same product is immediately re-added', async () => {
  let resolveObsolete!: (value: Product) => void;
  let resolveCurrent!: (value: Product) => void;
  lookup
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveObsolete = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCurrent = resolve;
        }),
    );
  openFavorites(chair.id);
  const obsolete = lookup.mock.calls[0][2];
  act(() => {
    useFavoritesStore.getState().remove(chair.id);
    useFavoritesStore.getState().toggle(chair.id);
  });
  expect(obsolete.aborted).toBe(true);
  await act(async () => resolveObsolete({ ...chair, name: 'Old name' }));
  expect(screen.queryByText('Old name')).toBeNull();
  await act(async () => resolveCurrent(chair));
  expect(await screen.findByRole('heading', { name: chair.name })).toBeTruthy();
});

it('cancels a pending add when the session changes and ignores its late stock response', async () => {
  let finish!: (value: Product) => void;
  lookup.mockResolvedValueOnce(chair).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const addToCart = vi.fn().mockResolvedValue(undefined);
  useCartStore.setState({ addToCart });
  openFavorites(chair.id);
  fireEvent.click(await addButton());
  const signal = lookup.mock.calls[1][2];

  const accountItems = [{ productId: 'table', quantity: 2 }];
  act(() => {
    useAuthStore.setState({ user: account });
    useCartStore.setState({ mode: 'authed', items: accountItems });
  });
  expect(signal.aborted).toBe(true);
  expect(screen.getByText(en.Favorites.accountUnavailable)).toBeTruthy();
  await act(async () => finish(chair));
  expect(addToCart).not.toHaveBeenCalled();
  expect(useCartStore.getState().items).toEqual(accountItems);
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
  expect(useFavoritesStore.getState().productIds).toEqual([chair.id]);
});
