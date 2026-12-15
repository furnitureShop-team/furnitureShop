import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import client from '@/axios';
import { registerAuthRecoveryNavigation } from '@/lib/authRecoveryNavigation';
import { advanceAuthSession, getAuthSession } from '@/lib/authSession';
import { cartApi } from '@/lib/cartApi';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartStore } from '@/store/useCartStore';
import type { AuthUser } from '@/types/auth';
import type { Product } from '@/types/product';

const initialAdapter = client.defaults.adapter;
const user = (id: string) => ({ id, role: 'USER' }) as AuthUser;
const credentials = { username: 'fixture', password: 'fixture' };
let removeNavigationHandler: (() => void) | undefined;

function response(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
) {
  return { config, data, status, statusText: String(status), headers: {} };
}

function unauthorized(config: InternalAxiosRequestConfig) {
  return new AxiosError(
    'Unauthorized',
    'ERR_BAD_REQUEST',
    config,
    undefined,
    response(config, {}, 401),
  );
}

beforeEach(() => {
  advanceAuthSession();
  useAuthStore.setState({
    user: user('first'),
    accessToken: 'first-token',
    isInitialized: true,
    isLoading: false,
  });
  useCartStore.setState({
    mode: 'guest',
    items: [],
    products: {},
    isMergeCompleted: false,
    isMergePending: false,
    pendingGuestItems: [],
  });
});

afterEach(() => {
  removeNavigationHandler?.();
  removeNavigationHandler = undefined;
  client.defaults.adapter = initialAdapter;
  vi.restoreAllMocks();
  window.localStorage.clear();
});

it.each(['different account', 'same account'])(
  'cancels a pending request after a new session for the %s',
  async (account) => {
    const pending = Promise.withResolvers<void>();
    const dispatch = vi.fn();
    const refresh = vi.spyOn(axios, 'post');
    const nextUser = user(account === 'same account' ? 'first' : 'second');
    vi.spyOn(useCartStore.getState(), 'setMode').mockResolvedValue(undefined);
    client.defaults.adapter = async (config) => {
      if (config.url === '/auth/logout') return response(config, {});
      if (config.url === '/auth/login')
        return response(config, { user: nextUser, accessToken: 'next-token' });
      dispatch(config.headers.get('Authorization'));
      await pending.promise;
      throw unauthorized(config);
    };

    const owner = getAuthSession();
    const outcome = client
      .get('/test/protected')
      .catch((error: unknown) => error);
    expect(dispatch).toHaveBeenCalledOnce();
    await useAuthStore.getState().logout();
    expect(await useAuthStore.getState().login(credentials)).toBe(true);
    pending.resolve();

    expect(owner.aborted).toBe(true);
    expect(axios.isCancel(await outcome)).toBe(true);
    expect(dispatch.mock.calls).toEqual([['Bearer first-token']]);
    expect(refresh).not.toHaveBeenCalled();
  },
);

it.each(['success', 'failure'])(
  'settles obsolete refresh waiters before a late refresh %s',
  async (result) => {
    const pending = Promise.withResolvers<{
      data: { user: AuthUser; accessToken: string };
    }>();
    const refresh = vi.spyOn(axios, 'post').mockReturnValue(pending.promise);
    const lifecycle: string[] = [];
    const navigate = vi.fn();
    removeNavigationHandler = registerAuthRecoveryNavigation(navigate);
    vi.spyOn(useCartStore.getState(), 'setMode').mockResolvedValue(undefined);
    client.defaults.adapter = async (config) => {
      if (config.url === '/auth/logout') {
        lifecycle.push('logout');
        return response(config, {});
      }
      if (config.url === '/auth/login') {
        lifecycle.push('login');
        return response(config, {
          user: user('second'),
          accessToken: 'second-token',
        });
      }
      throw unauthorized(config);
    };

    const requests = Promise.allSettled([
      client.get('/test/one'),
      client.get('/test/two'),
    ]);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    const logout = useAuthStore.getState().logout();
    expect(useAuthStore.getState().accessToken).toBeNull();
    const login = useAuthStore.getState().login(credentials);
    expect(
      (await requests).every(
        (entry) => entry.status === 'rejected' && axios.isCancel(entry.reason),
      ),
    ).toBe(true);
    expect(lifecycle).toEqual([]);
    if (result === 'success')
      pending.resolve({
        data: { user: user('first'), accessToken: 'old-refresh' },
      });
    else pending.reject(new Error('old refresh rejected'));

    await logout;
    expect(await login).toBe(true);
    expect(lifecycle).toEqual(['logout', 'login']);
    expect(navigate).not.toHaveBeenCalled();
    expect(useAuthStore.getState()).toMatchObject({
      user: user('second'),
      accessToken: 'second-token',
    });
  },
);

it('shares a same-session refresh and limits each waiter to one retry', async () => {
  const pending = Promise.withResolvers<{
    data: { user: AuthUser; accessToken: string };
  }>();
  const refresh = vi.spyOn(axios, 'post').mockReturnValue(pending.promise);
  const dispatch = vi.fn();
  client.defaults.adapter = async (config) => {
    dispatch(config.url, config.headers.get('Authorization'));
    throw unauthorized(config);
  };

  const owner = getAuthSession();
  const results = Promise.allSettled([
    client.get('/test/one'),
    client.get('/test/two'),
  ]);
  await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  pending.resolve({
    data: { user: user('first'), accessToken: 'renewed-token' },
  });

  expect(
    (await results).every(
      (entry) =>
        entry.status === 'rejected' && axios.isAxiosError(entry.reason),
    ),
  ).toBe(true);
  expect(refresh).toHaveBeenCalledOnce();
  expect(getAuthSession()).toBe(owner);
  expect(dispatch.mock.calls).toEqual([
    ['/test/one', 'Bearer first-token'],
    ['/test/two', 'Bearer first-token'],
    ['/test/one', 'Bearer renewed-token'],
    ['/test/two', 'Bearer renewed-token'],
  ]);
});

it('rejects refresh credentials belonging to a different account', async () => {
  vi.spyOn(axios, 'post').mockResolvedValue({
    data: { user: user('second'), accessToken: 'second-token' },
  });
  const dispatch = vi.fn();
  client.defaults.adapter = async (config) => {
    dispatch();
    throw unauthorized(config);
  };
  const outcome = client
    .get('/test/protected')
    .catch((error: unknown) => error);
  expect(axios.isCancel(await outcome)).toBe(true);
  expect(dispatch).toHaveBeenCalledOnce();
  expect(useAuthStore.getState().accessToken).toBeNull();
});

it('discards a successful response from an obsolete authenticated session', async () => {
  const pending = Promise.withResolvers<void>();
  const dispatch = vi.fn();
  client.defaults.adapter = async (config) => {
    dispatch(config.headers.get('Authorization'));
    await pending.promise;
    return response(config, { ok: true });
  };
  const request = client
    .get('/test/protected')
    .catch((error: unknown) => error);
  useAuthStore.getState().expireSession();
  pending.resolve();
  expect(axios.isCancel(await request)).toBe(true);
  expect(dispatch.mock.calls).toEqual([['Bearer first-token']]);
});

it('keeps guest checkout unauthenticated and strips a stale header', async () => {
  useAuthStore.getState().expireSession();
  const pending = Promise.withResolvers<void>();
  const dispatch = vi.fn();
  client.defaults.adapter = async (config) => {
    dispatch(config.headers.get('Authorization'));
    await pending.promise;
    return response(config, { id: 'fixture-order' });
  };
  const request = client
    .post('/orders', {}, { headers: { Authorization: 'Bearer obsolete' } })
    .catch((error: unknown) => error);
  useAuthStore.getState().expireSession();
  useAuthStore.setState({ user: user('second'), accessToken: 'second-token' });
  pending.resolve();
  expect(axios.isCancel(await request)).toBe(true);
  expect(dispatch.mock.calls).toEqual([[undefined]]);
});

it('keeps requests during sign-in separate from the new authenticated session', async () => {
  const loginReady = Promise.withResolvers<void>();
  const orderReady = Promise.withResolvers<void>();
  vi.spyOn(useCartStore.getState(), 'setMode').mockResolvedValue(undefined);
  const orderHeaders = vi.fn();
  client.defaults.adapter = async (config) => {
    if (config.url === '/auth/login') {
      await loginReady.promise;
      return response(config, {
        user: user('second'),
        accessToken: 'second-token',
      });
    }
    orderHeaders(config.headers.get('Authorization'));
    await orderReady.promise;
    return response(config, { id: 'fixture-order' });
  };

  const login = useAuthStore.getState().login(credentials);
  const guestOrder = client
    .post('/orders', {})
    .catch((error: unknown) => error);
  loginReady.resolve();
  expect(await login).toBe(true);
  orderReady.resolve();
  expect(axios.isCancel(await guestOrder)).toBe(true);
  expect((await client.post('/orders', {})).data).toEqual({
    id: 'fixture-order',
  });
  expect(orderHeaders.mock.calls).toEqual([
    [undefined],
    ['Bearer second-token'],
  ]);
});

it.each(['success', 'failure'])(
  'discards a late cart mutation %s after a session change',
  async (result) => {
    const product = { id: 'first-item', stock: 4 } as Product;
    const pending =
      Promise.withResolvers<Awaited<ReturnType<typeof cartApi.add>>>();
    vi.spyOn(cartApi, 'add').mockReturnValue(pending.promise);
    useCartStore.setState({
      mode: 'authed',
      isMergeCompleted: true,
      items: [{ productId: product.id, quantity: 1 }],
      products: { [product.id]: product },
    });
    const mutation = useCartStore
      .getState()
      .addToCart(product, 1)
      .catch((error: unknown) => error);
    useAuthStore.getState().expireSession();
    const nextItems = [{ productId: 'second-item', quantity: 3 }];
    useCartStore.setState({
      mode: 'authed',
      isMergeCompleted: true,
      items: nextItems,
    });
    if (result === 'success')
      pending.resolve({ productId: product.id, product, quantity: 2 });
    else pending.reject(new Error('old cart update failed'));
    await mutation;
    expect(useCartStore.getState().items).toEqual(nextItems);
    expect(useCartStore.getState().products).toEqual({});
  },
);
