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
import FavoritesPage from '@/app/[locale]/favorites/page';
import { FavoriteToggle } from '@/components/FavoriteToggle';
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

function localized(children: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={messages.en} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

beforeEach(() => {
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
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const auth = new Headers(init?.headers).get('authorization');
      if (path === '/api/wishlist/merge') {
        merges.push(auth ?? '');
        if (auth === 'Bearer token-a') await mergeA;
        return Response.json({ added: 1 });
      }
      if (path.startsWith('/api/wishlist?')) {
        return Response.json({
          data: auth === 'Bearer token-b' ? [] : [chair],
          page: 1,
          limit: 100,
          total: auth === 'Bearer token-b' ? 0 : 1,
          totalPages: 1,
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
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith('/api/wishlist?')) {
        wishlistReads += 1;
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
      resolve: (response: Response) => void;
    }> = [];
    const wishlistPage = (product: Product) =>
      Response.json({
        data: [product],
        page: 1,
        limit: 100,
        total: 1,
        totalPages: 1,
      });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (!String(input).startsWith('/api/wishlist?')) {
          throw new Error(`Unexpected request: ${input}`);
        }
        return new Promise<Response>((resolve) => {
          requests.push({
            authorization: new Headers(init?.headers).get('authorization'),
            signal: init?.signal,
            resolve,
          });
        });
      }),
    );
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
      await act(async () => requests[1].resolve(wishlistPage(chair)));
      await screen.findByRole('heading', { name: chair.name });
    } else {
      await screen.findByText(en.Favorites.empty);
    }

    expect(requests[0].signal?.aborted).toBe(true);
    await act(async () => requests[0].resolve(wishlistPage(oldProduct)));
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
  vi.spyOn(useCartStore.getState(), 'addToCart').mockResolvedValue();
  useCartStore.setState({ items: [] });
  render(localized(<FavoritesPage />));
  fireEvent.click(
    await screen.findByRole('button', { name: en.Product.addToCart }),
  );
  await screen.findByText(en.Favorites.addToCartError);
  expect(useCartStore.getState().items).toEqual([]);
});
