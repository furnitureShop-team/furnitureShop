import axios, { AxiosError, type AxiosAdapter } from 'axios';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axiosApi from '@/axios';
import AuthProvider from '@/providers/AuthProvider';
import { advanceAuthSession } from '@/lib/authSession';
import {
  redirectToLocalizedLogin,
  registerAuthRecoveryNavigation,
} from '@/lib/authRecoveryNavigation';

const { session, router } = vi.hoisted(() => ({
  router: { replace: vi.fn<(href: string) => void>() },
  session: {
    user: { id: 'test-user' },
    accessToken: 'old-token' as string | null,
    isInitialized: true,
    isLoading: false,
    wishlistSession: null as {
      user: { id: string };
      accessToken: string;
    } | null,
    restoreSession: vi.fn<() => Promise<void>>(),
    expireSession: vi.fn<() => AbortSignal>(),
    updateToken: vi.fn<(token: string) => void>(),
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => window.location.pathname,
}));

vi.mock('@/store/useAuthStore', () => ({
  selectWishlistSession: (state: typeof session) =>
    state.isInitialized &&
    state.wishlistSession &&
    state.user === state.wishlistSession.user
      ? state.wishlistSession
      : null,
  useAuthStore: Object.assign(
    (select: (state: typeof session) => unknown) => select(session),
    { getState: () => session, subscribe: vi.fn(() => vi.fn()) },
  ),
}));

const originalAdapter = axiosApi.defaults.adapter;
const disposers: Array<() => void> = [];

function failWith(status: number): AxiosAdapter {
  return async (config) => {
    throw new AxiosError('Request failed', undefined, config, undefined, {
      status,
      statusText: 'Failed',
      data: {},
      headers: {},
      config,
    });
  };
}

function mountProvider() {
  return render(
    <AuthProvider>
      <div>Application</div>
    </AuthProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  advanceAuthSession();
  session.accessToken = 'old-token';
  session.wishlistSession = {
    user: session.user,
    accessToken: 'old-token',
  };
  session.restoreSession.mockResolvedValue(undefined);
  session.expireSession.mockImplementation(() => {
    session.accessToken = null;
    return advanceAuthSession();
  });
  session.updateToken.mockImplementation((token) => {
    session.accessToken = token;
  });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  disposers.splice(0).forEach((dispose) => dispose());
  axiosApi.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('authentication recovery navigation', () => {
  it.each(['#results', '#part#two', '#%not-encoded', ''])(
    'restores the exact recovery fragment %s after the client route commits',
    (hash) => {
      const returnTo = `/en/catalog?categorySlug=chairs&page=2${hash}`;
      window.history.replaceState(null, '', returnTo);
      const view = mountProvider();
      redirectToLocalizedLogin();
      window.history.replaceState(null, '', router.replace.mock.calls[0][0]);
      view.rerender(<AuthProvider>Login</AuthProvider>);

      const nextHistoryState = { __NA: true, marker: 'preserve-router-state' };
      window.history.replaceState(
        nextHistoryState,
        '',
        `${returnTo}${hash || '#stale'}`,
      );
      view.rerender(<AuthProvider>Catalog</AuthProvider>);

      expect(
        `${window.location.pathname}${window.location.search}${window.location.hash}`,
      ).toBe(returnTo);
      expect(window.history.state).toEqual(nextHistoryState);
      expect(router.replace).toHaveBeenCalledOnce();
    },
  );

  it('does not overwrite a different destination after leaving login', () => {
    window.history.replaceState(null, '', '/en/catalog?page=2#results');
    const view = mountProvider();
    redirectToLocalizedLogin();
    window.history.replaceState(null, '', router.replace.mock.calls[0][0]);
    view.rerender(<AuthProvider>Login</AuthProvider>);
    window.history.replaceState(null, '', '/en/about#other');
    view.rerender(<AuthProvider>About</AuthProvider>);
    window.history.replaceState(null, '', '/en/catalog?page=2#other');
    view.rerender(<AuthProvider>Catalog</AuthProvider>);
    expect(window.location.hash).toBe('#other');
  });

  it('does not overwrite different query parameters after login', () => {
    window.history.replaceState(null, '', '/en/catalog?page=2#results');
    const view = mountProvider();
    redirectToLocalizedLogin();
    window.history.replaceState(null, '', router.replace.mock.calls[0][0]);
    view.rerender(<AuthProvider>Login</AuthProvider>);
    window.history.replaceState(null, '', '/en/catalog?page=3#other');
    view.rerender(<AuthProvider>Catalog</AuthProvider>);
    expect(window.location.search).toBe('?page=3');
    expect(window.location.hash).toBe('#other');
  });

  it.each(['ru', 'ky', 'en'])(
    'keeps the current path, query and hash after failed refresh in %s',
    async (locale) => {
      const path = `/${locale}/catalog?categorySlug=chairs&page=2#items`;
      window.history.replaceState(null, '', path);
      axiosApi.defaults.adapter = failWith(401);
      vi.spyOn(axios, 'post').mockRejectedValueOnce(
        new Error('Refresh expired'),
      );
      mountProvider();

      await expect(axiosApi.get('/orders/my')).rejects.toThrow(
        'Refresh expired',
      );

      expect(session.expireSession).toHaveBeenCalledOnce();
      expect(router.replace).toHaveBeenCalledOnce();
      const destination = new URL(
        router.replace.mock.calls[0][0],
        window.location.origin,
      );
      expect(destination.pathname).toBe(`/${locale}/login`);
      expect(destination.searchParams.get('returnTo')).toBe(path);
    },
  );

  it('uses the latest location when refresh finishes', async () => {
    window.history.replaceState(null, '', '/ky/catalog?page=1');
    let rejectRefresh!: (reason: Error) => void;
    const pending = new Promise<never>((_resolve, reject) => {
      rejectRefresh = reject;
    });
    const refresh = vi.spyOn(axios, 'post').mockReturnValueOnce(pending);
    axiosApi.defaults.adapter = failWith(401);
    mountProvider();
    const request = axiosApi.get('/orders/my');
    const rejected = expect(request).rejects.toThrow('Refresh expired');
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    window.history.replaceState(null, '', '/en/catalog?page=3#items');
    rejectRefresh(new Error('Refresh expired'));
    await rejected;
    const destination = new URL(
      router.replace.mock.calls[0][0],
      window.location.origin,
    );
    expect(destination.pathname).toBe('/en/login');
    expect(destination.searchParams.get('returnTo')).toBe(
      '/en/catalog?page=3#items',
    );
  });

  it('performs one refresh and one navigation for concurrent 401 responses', async () => {
    let rejectRefresh!: (reason: Error) => void;
    const pending = new Promise<never>((_resolve, reject) => {
      rejectRefresh = reject;
    });
    const refresh = vi.spyOn(axios, 'post').mockReturnValueOnce(pending);
    axiosApi.defaults.adapter = failWith(401);
    mountProvider();

    const requests = Promise.allSettled([
      axiosApi.get('/orders/my'),
      axiosApi.get('/cart'),
    ]);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    rejectRefresh(new Error('Refresh expired'));
    const results = await requests;

    expect(results.map((result) => result.status)).toEqual([
      'rejected',
      'rejected',
    ]);
    expect(refresh).toHaveBeenCalledOnce();
    expect(session.expireSession).toHaveBeenCalledOnce();
    expect(router.replace).toHaveBeenCalledOnce();
  });

  it('retries a protected request after a successful refresh without navigation', async () => {
    vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { accessToken: 'renewed-token', user: session.user },
    });
    const retryAdapter: AxiosAdapter = async (config) => {
      if (!('_retry' in config)) {
        return failWith(401)(config);
      }
      expect(config.headers.get('Authorization')).toBe('Bearer renewed-token');
      return {
        status: 200,
        statusText: 'OK',
        data: { ok: true },
        headers: {},
        config,
      };
    };
    axiosApi.defaults.adapter = retryAdapter;
    mountProvider();

    const response = await axiosApi.get('/orders/my');

    expect(response.data).toEqual({ ok: true });
    expect(session.expireSession).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it.each([
    ['/auth/login', 401],
    ['/orders/my', 500],
  ] as const)(
    'does not start recovery for %s with status %s',
    async (url, status) => {
      const refresh = vi.spyOn(axios, 'post');
      axiosApi.defaults.adapter = failWith(status);
      mountProvider();

      await expect(axiosApi.get(url)).rejects.toBeInstanceOf(AxiosError);

      expect(refresh).not.toHaveBeenCalled();
      expect(session.expireSession).not.toHaveBeenCalled();
      expect(router.replace).not.toHaveBeenCalled();
    },
  );

  it('does not unregister a newer navigation handler', () => {
    const first = vi.fn();
    const second = vi.fn();
    const unregisterFirst = registerAuthRecoveryNavigation(first);
    disposers.push(unregisterFirst);
    disposers.push(registerAuthRecoveryNavigation(second));

    unregisterFirst();
    redirectToLocalizedLogin();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it('falls back safely after the provider is unmounted', () => {
    const { unmount } = mountProvider();
    unmount();
    const replace = vi.fn();
    vi.stubGlobal('window', {
      location: {
        pathname: '/ky/cart',
        search: '?offer=1',
        hash: '#items',
        replace,
      },
    });

    redirectToLocalizedLogin();

    expect(router.replace).not.toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith(
      '/ky/login?returnTo=%2Fky%2Fcart%3Foffer%3D1%23items',
    );
  });

  it('does nothing during server rendering', () => {
    vi.stubGlobal('window', undefined);
    expect(() => redirectToLocalizedLogin()).not.toThrow();
    expect(router.replace).not.toHaveBeenCalled();
  });
});
