import type { AnchorHTMLAttributes } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios, {
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
  type AxiosRequestConfig,
} from 'axios';
import axiosApi from '@/axios';
import FavoritesPage from '@/app/[locale]/favorites/page';
import { FavoriteToggle } from '@/components/FavoriteToggle';
import { cartApi } from '@/lib/cartApi';
import { getPublicProductById } from '@/lib/cartProductApi';
import en from '@/messages/en.json';
import ky from '@/messages/ky.json';
import ru from '@/messages/ru.json';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartStore } from '@/store/useCartStore';
import { useFavoritesStore } from '@/store/useFavoritesStore';
import type { AuthUser } from '@/types/auth';
import type { Product } from '@/types/product';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));
vi.mock('@/lib/cartProductApi', () => ({
  getPublicProductById: vi.fn(),
}));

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
const lookup = vi.mocked(getPublicProductById);
const originalAdapter = axiosApi.defaults.adapter;

function setWishlistAdapter(
  handler: (
    config: Parameters<AxiosAdapter>[0],
  ) => Promise<AxiosResponse<unknown>>,
) {
  axiosApi.defaults.adapter = handler as AxiosAdapter;
}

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

beforeEach(() => {
  axiosApi.defaults.adapter = originalAdapter;
  axiosApi.defaults.adapter = (async (config) => {
    const url = config.url ?? '';
    const auth = config.headers?.get('Authorization');
    if (url.startsWith('/wishlist?')) {
      return {
        data:
          auth === 'Bearer token-b'
            ? { data: [], page: 1, limit: 100, total: 0, totalPages: 0 }
            : { data: [chair], page: 1, limit: 100, total: 1, totalPages: 1 },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    if (url === '/wishlist/merge') {
      return {
        data: { added: 1 },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    return {
      data: {},
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config,
    };
  }) as AxiosAdapter;
  useAuthStore.setState({
    user: null,
    accessToken: null,
    isInitialized: true,
    isLoading: false,
  });
  useCartStore.setState(useCartStore.getInitialState(), true);
  useFavoritesStore.setState({ productIds: [] });
  lookup.mockReset().mockResolvedValue(chair);
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  axiosApi.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
  localStorage.clear();
});

it('keeps guest favorites and blocks duplicate add clicks', async () => {
  useFavoritesStore.setState({ productIds: [chair.id] });
  await useCartStore.getState().setMode('guest');
  useCartStore.persist.rehydrate();

  render(localized(<FavoritesPage />));
  const add = await screen.findByRole('button', {
    name: en.Product.addToCart,
  });
  fireEvent.click(add);
  fireEvent.click(add);
  await screen.findByText(en.Favorites.addedToCart);
  expect(useCartStore.getState().items).toEqual([
    { productId: chair.id, quantity: 1 },
  ]);
  expect(useFavoritesStore.getState().productIds).toEqual([chair.id]);
});

it('rejects an out-of-stock item from a fresh product lookup', async () => {
  useFavoritesStore.setState({ productIds: [chair.id] });
  await useCartStore.getState().setMode('guest');
  lookup.mockResolvedValueOnce({ ...chair, stock: 0 });
  render(localized(<FavoritesPage />));
  await screen.findByRole('button', { name: en.Product.outOfStock });
  expect(useCartStore.getState().items).toEqual([]);
});

it('masks and isolates account favorites by account id', async () => {
  const account = { id: 'a', role: 'USER' } as AuthUser;
  useAuthStore.setState({
    user: account,
    accessToken: 'token-a',
    isInitialized: true,
    isLoading: false,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path.startsWith('/api/wishlist?')) {
        const authorization = new Headers(init?.headers).get('authorization');
        if (authorization === 'Bearer token-b') {
          return Response.json({
            data: [],
            page: 1,
            limit: 100,
            total: 0,
            totalPages: 0,
          });
        }
        return Response.json({
          data: [chair],
          page: 1,
          limit: 100,
          total: 1,
          totalPages: 1,
        });
      }
      return Response.json({}, { status: 404 });
    }),
  );
  useCartStore.setState({
    mode: 'authed',
    items: [],
    status: 'ready',
    isMergeCompleted: true,
    isMergePending: false,
  });
  render(
    localized(
      <>
        <FavoriteToggle productId={chair.id} productName={chair.name} />
        <FavoritesPage />
      </>,
    ),
  );
  await screen.findByRole('heading', { name: chair.name });
  expect(
    screen.getByRole('button', { name: 'Favorite Oak chair' }),
  ).toBeTruthy();

  useAuthStore.setState({
    user: { id: 'b', role: 'USER' } as AuthUser,
    accessToken: 'token-b',
  });
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: chair.name })).toBeNull(),
  );
});

it('gates account add until cart initialization and prevents duplicate account adds', async () => {
  const account = { id: 'cart-account', role: 'USER' } as AuthUser;
  useAuthStore.setState({
    user: account,
    accessToken: 'cart-token',
    isInitialized: true,
    isLoading: false,
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith('/api/wishlist?')) {
        return Response.json({
          data: [chair],
          page: 1,
          limit: 100,
          total: 1,
          totalPages: 1,
        });
      }
      return Response.json({}, { status: 404 });
    }),
  );
  useCartStore.setState({
    mode: 'authed',
    items: [],
    status: 'loading',
    isMergeCompleted: false,
    isMergePending: true,
  });
  render(localized(<FavoritesPage />));
  await screen.findByRole('heading', { name: chair.name });
  expect(
    (
      await screen.findByRole<HTMLButtonElement>('button', {
        name: en.Product.addToCart,
      })
    ).disabled,
  ).toBe(true);
  expect(screen.getByText(en.Product.cartNotReady)).toBeTruthy();

  useCartStore.setState({
    status: 'ready',
    isMergeCompleted: true,
    isMergePending: false,
  });
  const addToCart = vi
    .spyOn(useCartStore.getState(), 'addToCart')
    .mockImplementation(async (product) => {
      useCartStore.setState({
        items: [{ productId: product.id, quantity: 1 }],
      });
      return { status: 'added', quantity: 1 };
    });
  const add = await screen.findByRole<HTMLButtonElement>('button', {
    name: en.Product.addToCart,
  });
  fireEvent.click(add);
  fireEvent.click(add);
  await waitFor(() => expect(addToCart).toHaveBeenCalledTimes(1));
  await screen.findByText(en.Favorites.addedToCart);
});

it('clears stale account favorites immediately when switching users', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get('authorization');
      if (String(input).startsWith('/api/wishlist?')) {
        if (auth === 'Bearer token-a') {
          return Response.json({
            data: [chair],
            page: 1,
            limit: 100,
            total: 1,
            totalPages: 1,
          });
        }
        return Response.json({
          data: [],
          page: 1,
          limit: 100,
          total: 0,
          totalPages: 0,
        });
      }
      return Response.json({}, { status: 404 });
    }),
  );
  useAuthStore.setState({
    user: { id: 'a', role: 'USER' } as AuthUser,
    accessToken: 'token-a',
    isInitialized: true,
    isLoading: false,
  });
  useCartStore.setState({
    mode: 'authed',
    items: [],
    status: 'ready',
    isMergeCompleted: true,
    isMergePending: false,
  });
  render(localized(<FavoritesPage />));
  await screen.findByRole('heading', { name: chair.name });

  useAuthStore.setState({
    user: { id: 'b', role: 'USER' } as AuthUser,
    accessToken: 'token-b',
  });
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: chair.name })).toBeNull(),
  );
  expect(screen.queryByText(en.Favorites.empty)).toBeTruthy();
});

it('does not let a second account remerge guest IDs owned by a switched account', async () => {
  useFavoritesStore.setState({ productIds: [chair.id] });
  let resolveA!: () => void;
  const mergeA = new Promise<void>((resolve) => {
    resolveA = resolve;
  });
  const merges: string[] = [];
  setWishlistAdapter(async (config) => {
    const authValue = config.headers?.get('Authorization');
    const auth = typeof authValue === 'string' ? authValue : null;
    if (config.url === '/wishlist/merge') {
      merges.push(auth ?? '');
      if (auth === 'Bearer token-a') await mergeA;
      return {
        data: { added: 1 },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    if (config.url?.startsWith('/wishlist?')) {
      return {
        data: {
          data: auth === 'Bearer token-b' ? [] : [chair],
          page: 1,
          limit: 100,
          total: auth === 'Bearer token-b' ? 0 : 1,
          totalPages: auth === 'Bearer token-b' ? 0 : 1,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    return {
      data: {},
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config,
    };
  });
  useAuthStore.setState({
    user: { id: 'a', role: 'USER' } as AuthUser,
    accessToken: 'token-a',
    isInitialized: true,
    isLoading: false,
  });
  render(
    localized(<FavoriteToggle productId={chair.id} productName={chair.name} />),
  );
  await waitFor(() => expect(merges).toContain('Bearer token-a'));
  useAuthStore.setState({
    user: { id: 'b', role: 'USER' } as AuthUser,
    accessToken: 'token-b',
  });
  resolveA();
  await waitFor(() =>
    expect(
      merges.filter((authorization) => authorization === 'Bearer token-b'),
    ).toHaveLength(0),
  );
});

it('deduplicates account wishlist loads from multiple toggles', async () => {
  const account = { id: 'one', role: 'USER' } as AuthUser;
  useAuthStore.setState({
    user: account,
    accessToken: 'token-one',
    isInitialized: true,
    isLoading: false,
  });
  let wishlistReads = 0;
  setWishlistAdapter(async (config) => {
    if (config.url?.startsWith('/wishlist?')) {
      wishlistReads += 1;
      return {
        data: {
          data: [chair],
          page: 1,
          limit: 100,
          total: 1,
          totalPages: 1,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    return {
      data: {},
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config,
    };
  });
  render(
    localized(
      <>
        <FavoriteToggle productId={chair.id} productName={chair.name} />
        <FavoriteToggle productId={chair.id} productName={chair.name} />
      </>,
    ),
  );
  await waitFor(() => expect(wishlistReads).toBe(1));
});

it.each([
  { transition: 'token refresh', nextUserId: 'pending-user' },
  { transition: 'account switch', nextUserId: 'next-user' },
  { transition: 'logout', nextUserId: null },
])(
  'ignores a pending wishlist response after $transition',
  async ({ nextUserId }) => {
    const oldProduct = { ...chair, id: 'old-chair', name: 'Old chair' };
    const requests: Array<{
      authorization: string | null;
      signal: AbortSignal | null | undefined;
      config: InternalAxiosRequestConfig;
      resolve: (response: AxiosResponse<unknown>) => void;
    }> = [];
    const wishlistPage = (
      product: Product,
      config: InternalAxiosRequestConfig,
    ): AxiosResponse<unknown> => ({
      data: {
        data: [product],
        page: 1,
        limit: 100,
        total: 1,
        totalPages: 1,
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    });
    setWishlistAdapter((config) => {
      if (!config.url?.startsWith('/wishlist?')) {
        throw new Error(`Unexpected request: ${config.url}`);
      }
      return new Promise<AxiosResponse<unknown>>((resolve) => {
        requests.push({
          authorization:
            typeof config.headers?.get('Authorization') === 'string'
              ? (config.headers.get('Authorization') as string)
              : null,
          signal: config.signal as AbortSignal | null | undefined,
          config,
          resolve,
        });
      });
    });
    useAuthStore.setState({
      user: { id: 'pending-user', role: 'USER' } as AuthUser,
      accessToken: 'old-token',
    });
    render(
      localized(
        <>
          <FavoriteToggle productId={chair.id} productName={chair.name} />
          <FavoriteToggle
            productId={oldProduct.id}
            productName={oldProduct.name}
          />
          <FavoritesPage />
        </>,
      ),
    );
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0].authorization).toBe('Bearer old-token');

    act(() => {
      useAuthStore.setState({
        user: nextUserId
          ? ({ id: nextUserId, role: 'USER' } as AuthUser)
          : null,
        accessToken: nextUserId ? 'new-token' : null,
      });
    });

    if (nextUserId) {
      await waitFor(() => expect(requests).toHaveLength(2));
      expect(requests[1].authorization).toBe('Bearer new-token');
      await act(async () =>
        requests[1].resolve(wishlistPage(chair, requests[1].config)),
      );
      await screen.findByRole('heading', { name: chair.name });
    } else {
      await screen.findByText(en.Favorites.empty);
    }

    expect(requests[0].signal?.aborted).toBe(true);
    await act(async () =>
      requests[0].resolve(wishlistPage(oldProduct, requests[0].config)),
    );
    expect(screen.queryByRole('heading', { name: oldProduct.name })).toBeNull();
    expect(requests).toHaveLength(nextUserId ? 2 : 1);

    if (nextUserId) {
      expect(screen.getByRole('heading', { name: chair.name })).toBeTruthy();
      expect(screen.queryByText(en.Favorites.loading)).toBeNull();
      expect(
        screen
          .getByRole('button', { name: 'Favorite Oak chair' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
    } else {
      expect(screen.getByText(en.Favorites.empty)).toBeTruthy();
    }
  },
);

it('rehydrates guest favorites after a storage event', async () => {
  useFavoritesStore.setState({ productIds: [] });
  localStorage.setItem(
    'furniture_favorites',
    JSON.stringify({ state: { productIds: [chair.id] }, version: 1 }),
  );
  window.dispatchEvent(
    new StorageEvent('storage', {
      key: 'furniture_favorites',
      newValue: JSON.stringify({
        state: { productIds: [chair.id] },
        version: 1,
      }),
    }),
  );
  await useFavoritesStore.persist.rehydrate();
  await waitFor(() =>
    expect(useFavoritesStore.getState().productIds).toEqual([chair.id]),
  );
});

it('reports Add to Cart failure when quantity stays unchanged', async () => {
  useFavoritesStore.setState({ productIds: [chair.id] });
  await useCartStore.getState().setMode('guest');
  vi.spyOn(useCartStore.getState(), 'addToCart').mockResolvedValue({
    status: 'not-added',
  });
  useCartStore.setState({ items: [] });
  render(localized(<FavoritesPage />));
  fireEvent.click(
    await screen.findByRole('button', { name: en.Product.addToCart }),
  );
  await screen.findByText(en.Favorites.addToCartError);
  expect(useCartStore.getState().items).toEqual([]);
});

it.each([
  { mode: 'guest', locale: 'en' },
  { mode: 'guest', locale: 'ru' },
  { mode: 'guest', locale: 'ky' },
  { mode: 'account', locale: 'en' },
  { mode: 'account', locale: 'ru' },
  { mode: 'account', locale: 'ky' },
] as const)(
  'reports a missing product before adding in $mode favorites ($locale)',
  async ({ mode, locale }) => {
    if (mode === 'account') {
      useAuthStore.setState({
        user: { id: 'cart-account', role: 'USER' } as AuthUser,
        accessToken: 'cart-token',
      });
      useCartStore.setState({
        mode: 'authed',
        isMergeCompleted: true,
        status: 'ready',
      });
    } else {
      useFavoritesStore.setState({ productIds: [chair.id] });
    }
    const copy = messages[locale];
    render(localized(<FavoritesPage />, locale));
    const add = await screen.findByRole<HTMLButtonElement>('button', {
      name: copy.Product.addToCart,
    });
    const addToCart = vi.spyOn(useCartStore.getState(), 'addToCart');
    const pending = Promise.withResolvers<Product | null>();
    lookup.mockReturnValueOnce(pending.promise);

    fireEvent.click(add);
    expect(add.disabled).toBe(true);
    await act(async () => pending.resolve(null));

    expect(addToCart).not.toHaveBeenCalled();
    expect(useCartStore.getState().items).toEqual([]);
    expect(screen.queryByText(copy.Favorites.addedToCart)).toBeNull();
    expect(add.disabled).toBe(false);
    expect(screen.getByRole('alert').textContent).toBe(
      copy.Favorites.unavailable,
    );
  },
);

it('ignores a missing guest product returned after cancellation', async () => {
  useFavoritesStore.setState({ productIds: [chair.id] });
  render(localized(<FavoritesPage />));
  const add = await screen.findByRole<HTMLButtonElement>('button', {
    name: en.Product.addToCart,
  });
  const addToCart = vi.spyOn(useCartStore.getState(), 'addToCart');
  const pending = Promise.withResolvers<Product | null>();
  lookup.mockReturnValueOnce(pending.promise);
  fireEvent.click(add);
  const signal = lookup.mock.lastCall?.[2];
  expect(signal?.aborted).toBe(false);
  act(() => useFavoritesStore.setState({ productIds: [] }));
  expect(signal?.aborted).toBe(true);
  await act(async () => pending.resolve(null));
  expect(addToCart).not.toHaveBeenCalled();
  expect(useCartStore.getState().items).toEqual([]);
  expect(screen.queryByText(en.Favorites.unavailable)).toBeNull();
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
});

it('ignores a missing account product returned after switching users', async () => {
  useAuthStore.setState({
    user: { id: 'account-a', role: 'USER' } as AuthUser,
    accessToken: 'token-a',
  });
  useCartStore.setState({
    mode: 'authed',
    isMergeCompleted: true,
    status: 'ready',
  });
  render(localized(<FavoritesPage />));
  const add = await screen.findByRole<HTMLButtonElement>('button', {
    name: en.Product.addToCart,
  });
  const addToCart = vi.spyOn(useCartStore.getState(), 'addToCart');
  const pending = Promise.withResolvers<Product | null>();
  lookup.mockReturnValueOnce(pending.promise);
  fireEvent.click(add);
  act(() =>
    useAuthStore.setState({
      user: { id: 'account-b', role: 'USER' } as AuthUser,
      accessToken: 'token-other',
    }),
  );
  await act(async () => pending.resolve(null));
  const newAdd = await screen.findByRole<HTMLButtonElement>('button', {
    name: en.Product.addToCart,
  });
  expect(newAdd.disabled).toBe(false);
  expect(addToCart).not.toHaveBeenCalled();
  expect(useCartStore.getState().items).toEqual([]);
  expect(screen.queryByText(en.Favorites.unavailable)).toBeNull();
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
});

it('rechecks guest cart hydration after the fresh stock lookup', async () => {
  useFavoritesStore.setState({ productIds: [chair.id] });
  render(localized(<FavoritesPage />));
  const add = await screen.findByRole<HTMLButtonElement>('button', {
    name: en.Product.addToCart,
  });
  const pending = Promise.withResolvers<Product>();
  lookup.mockReturnValueOnce(pending.promise);
  const addToCart = vi.spyOn(useCartStore.getState(), 'addToCart');
  fireEvent.click(add);
  const hydration = vi
    .spyOn(useCartStore.persist, 'hasHydrated')
    .mockReturnValue(false);
  await act(async () => pending.resolve(chair));
  expect(addToCart).not.toHaveBeenCalled();
  expect(useCartStore.getState().items).toEqual([]);
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
  expect(screen.getByText(en.Product.cartNotReady)).toBeTruthy();
  hydration.mockReturnValue(true);
  await act(async () => useCartStore.persist.rehydrate());
  await waitFor(() => expect(add.disabled).toBe(false));
  expect(addToCart).not.toHaveBeenCalled();
  fireEvent.click(add);
  await screen.findByText(en.Favorites.addedToCart);
  expect(useCartStore.getState().items).toEqual([
    { productId: chair.id, quantity: 1 },
  ]);
});

it('rechecks authenticated cart readiness after the fresh stock lookup', async () => {
  useAuthStore.setState({
    user: { id: 'cart-account', role: 'USER' } as AuthUser,
    accessToken: 'cart-token',
  });
  useCartStore.setState({
    mode: 'authed',
    isMergeCompleted: true,
    status: 'ready',
  });
  const cartAdd = vi
    .spyOn(cartApi, 'add')
    .mockResolvedValue({ productId: chair.id, product: chair, quantity: 1 });
  render(localized(<FavoritesPage />));
  const add = await screen.findByRole<HTMLButtonElement>('button', {
    name: en.Product.addToCart,
  });
  const pending = Promise.withResolvers<Product>();
  lookup.mockReturnValueOnce(pending.promise);
  fireEvent.click(add);
  act(() =>
    useCartStore.setState({
      isMergeCompleted: false,
      isMergePending: true,
      status: 'loading',
    }),
  );
  await act(async () => pending.resolve(chair));
  expect(cartAdd).not.toHaveBeenCalled();
  expect(useCartStore.getState().items).toEqual([]);
  expect(screen.queryByText(en.Favorites.addedToCart)).toBeNull();
  expect(screen.getByText(en.Product.cartNotReady)).toBeTruthy();
  expect(add.disabled).toBe(true);
  act(() =>
    useCartStore.setState({
      isMergeCompleted: true,
      isMergePending: false,
      status: 'ready',
    }),
  );
  expect(cartAdd).not.toHaveBeenCalled();
  expect(add.disabled).toBe(false);
  fireEvent.click(add);
  await screen.findByText(en.Favorites.addedToCart);
  expect(cartAdd).toHaveBeenCalledOnce();
  expect(useCartStore.getState().items).toEqual([
    { productId: chair.id, quantity: 1 },
  ]);
});

it('does not apply refresh token returned for a different account', async () => {
  useAuthStore.setState({
    user: { id: 'account-a', role: 'USER' } as AuthUser,
    accessToken: 'old-a',
    isInitialized: true,
    isLoading: false,
  });
  let refreshCalls = 0;
  axiosApi.defaults.adapter = (async (config) => {
    if (config.url === '/auth/refresh') {
      return {
        data: { accessToken: 'token-b', user: { id: 'account-b' } },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    throw new axios.AxiosError(
      'Unauthorized',
      'ERR_BAD_REQUEST',
      config,
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config,
        data: {},
      },
    );
  }) as AxiosAdapter;
  vi.spyOn(axios, 'post').mockImplementationOnce(async (url) => {
    refreshCalls += 1;
    expect(url).toBe('/api/auth/refresh');
    return {
      data: { accessToken: 'token-b', user: { id: 'account-b' } },
    } as unknown as AxiosResponse<{
      accessToken: string;
      user: { id: string };
    }>;
  });

  await expect(
    axiosApi.request({
      url: '/wishlist',
      method: 'get',
      expectedAccountId: 'account-a',
    } as AxiosRequestConfig & { expectedAccountId: string }),
  ).rejects.toBeDefined();
  expect(refreshCalls).toBe(1);
  expect(useAuthStore.getState().accessToken).toBe('old-a');
});

it('does not let an old refresh failure expire a new account', async () => {
  useAuthStore.setState({
    user: { id: 'old-account', role: 'USER' } as AuthUser,
    accessToken: 'old-token',
    isInitialized: true,
    isLoading: false,
  });
  axiosApi.defaults.adapter = (async (config) => {
    throw new axios.AxiosError(
      'Unauthorized',
      'ERR_BAD_REQUEST',
      config,
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config,
        data: {},
      },
    );
  }) as AxiosAdapter;
  let rejectRefresh!: (reason: unknown) => void;
  const refresh = new Promise<never>((_resolve, reject) => {
    rejectRefresh = reject;
  });
  vi.spyOn(axios, 'post').mockImplementationOnce(() => refresh);
  const expireSpy = vi.spyOn(useAuthStore.getState(), 'expireSession');

  const request = axiosApi.request({
    url: '/wishlist',
    method: 'get',
    expectedAccountId: 'old-account',
  } as AxiosRequestConfig & { expectedAccountId: string });
  await vi.waitFor(() =>
    expect(axios.post).toHaveBeenCalledWith(
      '/api/auth/refresh',
      {},
      { withCredentials: true },
    ),
  );
  useAuthStore.setState({
    user: { id: 'new-account', role: 'USER' } as AuthUser,
    accessToken: 'new-token',
  });
  rejectRefresh(new Error('old refresh failed'));

  await expect(request).rejects.toBeDefined();
  expect(useAuthStore.getState().user?.id).toBe('new-account');
  expect(expireSpy).not.toHaveBeenCalled();
});

it('coalesces parallel 401 refreshes into one refresh', async () => {
  useAuthStore.setState({
    user: { id: 'parallel-a', role: 'USER' } as AuthUser,
    accessToken: 'parallel-old',
    isInitialized: true,
    isLoading: false,
  });
  let unauthorizedAttempts = 0;
  let refreshCalls = 0;
  axiosApi.defaults.adapter = (async (config) => {
    unauthorizedAttempts += 1;
    throw new axios.AxiosError(
      'Unauthorized',
      'ERR_BAD_REQUEST',
      config,
      undefined,
      {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config,
        data: {},
      },
    );
  }) as AxiosAdapter;
  vi.spyOn(axios, 'post').mockResolvedValue({
    data: { accessToken: 'parallel-new', user: { id: 'parallel-a' } },
  } as unknown as AxiosResponse<{ accessToken: string; user: { id: string } }>);
  vi.spyOn(axios, 'post').mockImplementation(async () => {
    refreshCalls += 1;
    return {
      data: { accessToken: 'parallel-new', user: { id: 'parallel-a' } },
    } as unknown as AxiosResponse<{
      accessToken: string;
      user: { id: string };
    }>;
  });

  const requests = await Promise.allSettled([
    axiosApi.request({
      url: '/wishlist',
      method: 'get',
      expectedAccountId: 'parallel-a',
    } as AxiosRequestConfig & { expectedAccountId: string }),
    axiosApi.request({
      url: '/wishlist',
      method: 'get',
      expectedAccountId: 'parallel-a',
    } as AxiosRequestConfig & { expectedAccountId: string }),
  ]);
  expect(requests.every((request) => request.status === 'rejected')).toBe(true);
  expect(refreshCalls).toBe(1);
  expect(unauthorizedAttempts).toBeGreaterThanOrEqual(2);
});

it('refreshes an expired token and retries a 401 wishlist request once', async () => {
  const account = { id: 'refresh-account', role: 'USER' } as AuthUser;
  useAuthStore.setState({
    user: account,
    accessToken: 'old-token',
    isInitialized: true,
    isLoading: false,
  });
  useCartStore.setState({
    mode: 'authed',
    items: [],
    status: 'ready',
    isMergeCompleted: true,
    isMergePending: false,
  });
  let wishlistCalls = 0;
  setWishlistAdapter(async (config) => {
    if (config.url?.startsWith('/wishlist?')) {
      wishlistCalls += 1;
      if (wishlistCalls === 1) {
        throw new axios.AxiosError(
          'Unauthorized',
          'ERR_BAD_REQUEST',
          config,
          undefined,
          {
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config,
            data: {},
          },
        );
      }
      expect(config.headers?.get('Authorization')).toBe(
        'Bearer refreshed-token',
      );
      return {
        data: {
          data: [chair],
          page: 1,
          limit: 100,
          total: 1,
          totalPages: 1,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    return {
      data: {},
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config,
    };
  });
  vi.spyOn(axios, 'post').mockResolvedValueOnce({
    data: { accessToken: 'refreshed-token', tokenType: 'Bearer' },
  });

  render(localized(<FavoritesPage />));
  await screen.findByRole('heading', { name: chair.name });
  expect(wishlistCalls).toBe(2);
  expect(useAuthStore.getState().accessToken).toBe('refreshed-token');
});

it('completes PUT before showing server wishlist state', async () => {
  const account = { id: 'put-account', role: 'USER' } as AuthUser;
  useAuthStore.setState({
    user: account,
    accessToken: 'put-token',
    isInitialized: true,
    isLoading: false,
  });
  useCartStore.setState({
    mode: 'authed',
    items: [],
    status: 'ready',
    isMergeCompleted: true,
    isMergePending: false,
  });
  const operations: string[] = [];
  let serverSaved = false;
  setWishlistAdapter(async (config) => {
    if (config.url === '/wishlist/chair' && config.method === 'put') {
      operations.push('PUT');
      serverSaved = true;
      return {
        data: { productId: chair.id },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    if (config.url?.startsWith('/wishlist?')) {
      operations.push('GET');
      return {
        data: {
          data: serverSaved ? [chair] : [],
          page: 1,
          limit: 100,
          total: serverSaved ? 1 : 0,
          totalPages: serverSaved ? 1 : 0,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    return {
      data: {},
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config,
    };
  });

  render(
    localized(
      <>
        <FavoriteToggle productId={chair.id} productName={chair.name} />
        <FavoritesPage />
      </>,
    ),
  );
  await screen.findByText(en.Favorites.empty);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Favorite Oak chair',
    }),
  );
  await screen.findByRole('heading', { name: chair.name });
  expect(operations).toEqual(['GET', 'PUT', 'GET']);
  expect(serverSaved).toBe(true);
});

it('retries a failed PUT mutation and restores server wishlist state', async () => {
  const account = { id: 'put-retry', role: 'USER' } as AuthUser;
  useAuthStore.setState({
    user: account,
    accessToken: 'put-retry-token',
    isInitialized: true,
    isLoading: false,
  });
  useCartStore.setState({
    mode: 'authed',
    items: [],
    status: 'ready',
    isMergeCompleted: true,
    isMergePending: false,
  });
  let putAttempts = 0;
  let serverSaved = false;
  const operations: string[] = [];
  setWishlistAdapter(async (config) => {
    if (config.url === '/wishlist/chair' && config.method === 'put') {
      operations.push('PUT');
      putAttempts += 1;
      if (putAttempts === 1) {
        throw new axios.AxiosError(
          'Unavailable',
          'ERR_BAD_RESPONSE',
          config,
          undefined,
          {
            status: 503,
            statusText: 'Unavailable',
            headers: {},
            config,
            data: {},
          },
        );
      }
      serverSaved = true;
      return {
        data: { productId: chair.id },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    if (config.url?.startsWith('/wishlist?')) {
      operations.push('GET');
      return {
        data: {
          data: serverSaved ? [chair] : [],
          page: 1,
          limit: 100,
          total: serverSaved ? 1 : 0,
          totalPages: serverSaved ? 1 : 0,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    return {
      data: {},
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config,
    };
  });

  render(
    localized(
      <>
        <FavoriteToggle productId={chair.id} productName={chair.name} />
        <FavoritesPage />
      </>,
    ),
  );
  await screen.findByText(en.Favorites.empty);
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Favorite Oak chair',
    }),
  );
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: en.Favorites.retry }));
  await screen.findByRole('heading', { name: chair.name });
  expect(putAttempts).toBe(2);
  expect(serverSaved).toBe(true);
  expect(operations).toEqual(['GET', 'PUT', 'PUT', 'GET']);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('does not leave busy stuck when access token changes during DELETE', async () => {
  const account = { id: 'change-account', role: 'USER' } as AuthUser;
  useAuthStore.setState({
    user: account,
    accessToken: 'token-old',
    isInitialized: true,
    isLoading: false,
  });
  useCartStore.setState({
    mode: 'authed',
    items: [],
    status: 'ready',
    isMergeCompleted: true,
    isMergePending: false,
  });
  let resolveDelete!: (value: AxiosResponse<unknown>) => void;
  const deleteResponse = new Promise<AxiosResponse<unknown>>((resolve) => {
    resolveDelete = resolve;
  });
  setWishlistAdapter(async (config) => {
    if (config.url?.startsWith('/wishlist?')) {
      return {
        data: {
          data: [chair],
          page: 1,
          limit: 100,
          total: 1,
          totalPages: 1,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    if (config.url === '/wishlist/chair' && config.method === 'delete') {
      return await deleteResponse;
    }
    return {
      data: {},
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config,
    };
  });

  render(localized(<FavoritesPage />));
  await screen.findByRole('heading', { name: chair.name });
  fireEvent.click(
    await screen.findByRole('button', {
      name: en.Favorites.removeNamed.replace('{name}', chair.name),
    }),
  );
  useAuthStore.setState({
    accessToken: 'token-new',
  });
  resolveDelete({
    data: { success: true },
    status: 200,
    statusText: 'OK',
    headers: {},
    config: {} as InternalAxiosRequestConfig,
  });
  await waitFor(() =>
    expect(
      screen.queryByRole('button', {
        name: en.Favorites.removeNamed.replace('{name}', chair.name),
      }),
    ).not.toBeNull(),
  );
  expect(useAuthStore.getState().accessToken).toBe('token-new');
});

it('shows a 503 change error with retry and restores the loaded list', async () => {
  const account = { id: 'retry-account', role: 'USER' } as AuthUser;
  useAuthStore.setState({
    user: account,
    accessToken: 'retry-token',
    isInitialized: true,
    isLoading: false,
  });
  useCartStore.setState({
    mode: 'authed',
    items: [],
    status: 'ready',
    isMergeCompleted: true,
    isMergePending: false,
  });
  let deleteAttempts = 0;
  setWishlistAdapter(async (config) => {
    if (config.url?.startsWith('/wishlist?')) {
      return {
        data: {
          data: [chair],
          page: 1,
          limit: 100,
          total: 1,
          totalPages: 1,
        },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    if (config.url === '/wishlist/chair' && config.method === 'delete') {
      deleteAttempts += 1;
      if (deleteAttempts === 1) {
        throw new axios.AxiosError(
          'Unavailable',
          'ERR_BAD_RESPONSE',
          config,
          undefined,
          {
            status: 503,
            statusText: 'Unavailable',
            headers: {},
            config,
            data: {},
          },
        );
      }
      return {
        data: { success: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      };
    }
    return {
      data: {},
      status: 404,
      statusText: 'Not Found',
      headers: {},
      config,
    };
  });

  render(localized(<FavoritesPage />));
  await screen.findByRole('heading', { name: chair.name });
  fireEvent.click(
    await screen.findByRole('button', {
      name: en.Favorites.removeNamed.replace('{name}', chair.name),
    }),
  );
  await screen.findByRole('alert');
  expect(deleteAttempts).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: en.Favorites.retry }));
  await waitFor(() => expect(deleteAttempts).toBe(2));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(screen.queryByRole('heading', { name: chair.name })).toBeNull();
});
