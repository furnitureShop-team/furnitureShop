import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import axios, {
  AxiosError,
  AxiosHeaders,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import axiosApi from '@/axios';
import en from '@/messages/en.json';
import { useAccountFavorites } from '@/store/useAccountFavorites';
import { useAuthStore } from '@/store/useAuthStore';
import { useFavoritesStore } from '@/store/useFavoritesStore';
import type { AuthUser } from '@/types/auth';

vi.mock('@/lib/authRecoveryNavigation', () => ({
  redirectToLocalizedLogin: vi.fn(),
}));

const originalAdapter = axiosApi.defaults.adapter;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

function response(config: InternalAxiosRequestConfig, data: unknown = {}) {
  return { status: 200, statusText: 'OK', config, data, headers: {} };
}

function unauthorized(config: InternalAxiosRequestConfig) {
  return new AxiosError('HTTP 401', 'ERR_BAD_REQUEST', config, undefined, {
    ...response(config),
    status: 401,
    statusText: 'Unauthorized',
  });
}

function refreshResponse(accessToken: string, accountId = 'a'): AxiosResponse {
  return response(
    { headers: new AxiosHeaders() },
    { accessToken, tokenType: 'Bearer', user: { id: accountId } },
  );
}

function scoped(url: string) {
  return axiosApi.request({
    url,
    expectedAccountId: 'a',
  } as AxiosRequestConfig & { expectedAccountId: string });
}

function wishlistPage(ids: string[]) {
  return {
    data: ids.map((id) => ({ id, name: id })),
    page: 1,
    limit: 100,
    total: ids.length,
    totalPages: ids.length ? 1 : 0,
  };
}

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

function mountFavorites() {
  const hook = renderHook(({ enabled }) => useAccountFavorites(enabled), {
    wrapper,
    initialProps: { enabled: false },
  });
  hook.rerender({ enabled: true });
  return hook;
}

beforeEach(() => {
  useAuthStore.setState({
    user: { id: 'a', role: 'USER' } as AuthUser,
    accessToken: 'old',
    isInitialized: true,
    isLoading: false,
  });
  useFavoritesStore.setState({ productIds: [], mergeOwners: {} });
});

afterEach(() => {
  cleanup();
  axiosApi.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
  localStorage.clear();
});

it.each([
  { label: 'immediately', delay: 0 },
  { label: 'after the 30-second cache window', delay: 31_000 },
])(
  'limits parallel 401 retries to one refresh and one replay $label',
  async ({ delay }) => {
    const pendingRefresh = deferred<AxiosResponse>();
    let now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const refresh = vi
      .spyOn(axios, 'post')
      .mockReturnValueOnce(pendingRefresh.promise)
      .mockResolvedValue(refreshResponse('fresh-late'));
    const calls: Record<string, string[]> = {};

    axiosApi.defaults.adapter = async (config) => {
      const url = config.url!;
      const tokens = (calls[url] ??= []);
      tokens.push(String(config.headers.get('Authorization')));
      if (url.endsWith('two') && tokens.length === 2) now += delay;
      if (tokens.length <= 2) throw unauthorized(config);
      return response(config);
    };

    const pending = Promise.allSettled([
      scoped('/wishlist/one'),
      scoped('/wishlist/two'),
    ]);
    await vi.waitFor(() => expect(Object.keys(calls)).toHaveLength(2));
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    // Allow the second 401 to enter the shared refresh before resolving it.
    await new Promise((finish) => setTimeout(finish, 10));
    pendingRefresh.resolve(refreshResponse('fresh1'));
    const results = await pending;

    expect.soft(refresh).toHaveBeenCalledTimes(1);
    expect
      .soft(calls['/wishlist/one'])
      .toEqual(['Bearer old', 'Bearer fresh1']);
    expect
      .soft(calls['/wishlist/two'])
      .toEqual(['Bearer old', 'Bearer fresh1']);
    expect(results.map((result) => result.status)).toEqual([
      'rejected',
      'rejected',
    ]);
  },
);

it('cancels both parallel requests when refresh returns a different account', async () => {
  const pendingRefresh = deferred<AxiosResponse>();
  const wrongAccount = refreshResponse('b-token', 'b');
  const refresh = vi
    .spyOn(axios, 'post')
    .mockReturnValueOnce(pendingRefresh.promise)
    .mockResolvedValue(wrongAccount);
  const requests: string[] = [];
  axiosApi.defaults.adapter = async (config) => {
    requests.push(`${config.url}:${config.headers.get('Authorization')}`);
    throw unauthorized(config);
  };

  const pending = Promise.allSettled([
    scoped('/wishlist/one'),
    scoped('/wishlist/two'),
  ]);
  await vi.waitFor(() => expect(requests).toHaveLength(2));
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  await new Promise((finish) => setTimeout(finish, 10));
  pendingRefresh.resolve(wrongAccount);
  const results = await pending;

  expect.soft(refresh).toHaveBeenCalledTimes(1);
  expect
    .soft(requests)
    .toEqual(['/wishlist/one:Bearer old', '/wishlist/two:Bearer old']);
  expect.soft(useAuthStore.getState().accessToken).toBe('old');
  expect(results.map((result) => result.status)).toEqual([
    'rejected',
    'rejected',
  ]);
});

it.each(['PUT', 'DELETE'] as const)(
  'reflects committed server state when the token rotates during delayed %s',
  async (method) => {
    const initial = method === 'PUT' ? [] : ['chair'];
    const committed = method === 'PUT' ? ['chair'] : [];
    let server = initial;
    const pendingMutation = deferred<AxiosResponse>();
    const reads: string[][] = [];
    const mutations: InternalAxiosRequestConfig[] = [];

    axiosApi.defaults.adapter = async (config) => {
      if (config.method === 'get') {
        reads.push([...server]);
        return response(config, wishlistPage(server));
      }
      if (config.method === method.toLowerCase()) {
        mutations.push(config);
        return pendingMutation.promise;
      }
      throw new Error(`Unexpected request: ${config.method} ${config.url}`);
    };

    const hook = mountFavorites();
    await waitFor(() => expect(hook.result.current.complete).toBe(true));
    act(() => {
      void hook.result.current.change('chair', method);
    });
    await waitFor(() => expect(mutations).toHaveLength(1));

    await act(async () => {
      useAuthStore.getState().updateToken('fresh');
    });
    // Keep the mutation pending while the token-change effects run. The mock
    // server may commit the already-received request even if the client aborts.
    await act(async () => {
      await new Promise((finish) => setTimeout(finish, 0));
    });
    const readsBeforeCommit = reads.length;
    expect.soft(hook.result.current.busy).toBe(true);

    server = committed;
    await act(async () => pendingMutation.resolve(response(mutations[0])));
    await waitFor(() => expect(hook.result.current.busy).toBe(false));

    expect.soft(server).toEqual(committed);
    expect.soft(mutations).toHaveLength(1);
    expect.soft(reads[0]).toEqual(initial);
    expect.soft(hook.result.current.error).toBeNull();
    expect.soft(hook.result.current.complete).toBe(true);
    await waitFor(() =>
      expect(
        hook.result.current.products?.map((product) => product.id),
        `GET snapshots: ${JSON.stringify(reads)}; before commit: ${readsBeforeCommit}`,
      ).toEqual(committed),
    );
  },
);

it('reuses a completed wishlist when another component mounts with the same token', async () => {
  let reads = 0;
  axiosApi.defaults.adapter = async (config) => {
    if (config.method !== 'get') throw new Error(`Unexpected ${config.method}`);
    reads += 1;
    return response(config, wishlistPage(['chair']));
  };

  const first = mountFavorites();
  await waitFor(() => expect(first.result.current.complete).toBe(true));
  const second = renderHook(() => useAccountFavorites(true), { wrapper });
  await waitFor(() => expect(second.result.current.complete).toBe(true));

  expect
    .soft(first.result.current.products?.map((product) => product.id))
    .toEqual(['chair']);
  expect
    .soft(second.result.current.products?.map((product) => product.id))
    .toEqual(['chair']);
  expect.soft(first.result.current.busy).toBe(false);
  expect.soft(second.result.current.busy).toBe(false);
  expect(reads).toBe(1);
});
