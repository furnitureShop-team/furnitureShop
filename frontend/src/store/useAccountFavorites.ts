'use client';

import { useEffect } from 'react';
import { useLocale } from 'next-intl';
import { create } from 'zustand';
import { isLocale, routing, type Locale } from '@/i18n/routing';
import { retryAfterMilliseconds } from '@/lib/retryAfter';
import type { Product, ProductPage } from '@/types/product';
import { useAuthStore } from './useAuthStore';
import {
  confirmGuestFavorites,
  mergeGuestFavorites,
} from './useFavoritesStore';

export const FAVORITES_PAGE_SIZE = 25;

type FavoritesError =
  | 'loadError'
  | 'saveError'
  | 'removeError'
  | 'mergeError'
  | 'sessionExpired'
  | 'rateLimited';

interface AccountFavoritesState {
  key: string | null;
  userId: string | null;
  locale: Locale | null;
  products: Product[] | null;
  total: number | null;
  complete: boolean;
  busy: boolean;
  retryAt: number | null;
  retryRemoval: string | null;
  error: FavoritesError | null;
}

const initial: AccountFavoritesState = {
  key: null,
  userId: null,
  locale: null,
  products: null,
  total: null,
  complete: false,
  busy: false,
  retryAt: null,
  retryRemoval: null,
  error: null,
};

const useAccountFavoritesStore = create<AccountFavoritesState>(() => initial);
let activeRequest: {
  controller: AbortController;
  accessToken: string;
} | null = null;

interface AuthSnapshot {
  isInitialized: boolean;
  user: { id: string } | null;
  accessToken: string | null;
}

function currentAuthSnapshot(
  fallback?: AuthSnapshot,
): AuthSnapshot | undefined {
  if (typeof useAuthStore.getState === 'function') {
    return useAuthStore.getState() as unknown as AuthSnapshot;
  }
  return fallback;
}

async function requestWishlist(
  controller: AbortController,
  accessToken: string,
  userId: string,
  path: string,
  method: 'GET' | 'PUT' | 'DELETE' | 'POST' = 'GET',
  body?: unknown,
) {
  if (
    controller.signal.aborted ||
    !accessToken ||
    currentAuthSnapshot()?.user?.id !== userId
  ) {
    throw new DOMException('Favorites session changed', 'AbortError');
  }
  const response = await fetch(`/api/wishlist${path}`, {
    method,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const error = new Error(`Wishlist request failed (${response.status})`);
    Object.assign(error, {
      status: response.status,
      retryAfter:
        response.status === 429
          ? retryAfterMilliseconds(response.headers.get('Retry-After'))
          : null,
    });
    throw error;
  }
  return response;
}

async function synchronize(
  userId: string,
  accessToken: string,
  locale: Locale,
  isCurrent: () => boolean,
  force = false,
) {
  const key = `${userId}:${locale}`;
  const current = useAccountFavoritesStore.getState();
  const loadingWithCurrentToken =
    current.busy &&
    activeRequest?.accessToken === accessToken &&
    !activeRequest.controller.signal.aborted;
  if (
    !force &&
    current.key === key &&
    (current.complete || loadingWithCurrentToken)
  ) {
    return;
  }

  activeRequest?.controller.abort();
  const controller = new AbortController();
  activeRequest = { controller, accessToken };
  useAccountFavoritesStore.setState({
    key,
    userId,
    locale,
    products: null,
    total: null,
    complete: false,
    busy: true,
    retryAt: null,
    retryRemoval: null,
    error: null,
  });

  try {
    const reserved = await mergeGuestFavorites(
      userId,
      () => isCurrent() && !controller.signal.aborted,
      async (productIds) => {
        await requestWishlist(
          controller,
          accessToken,
          userId,
          '/merge',
          'POST',
          { productIds },
        );
      },
    );

    const byId = new Map<string, Product>();
    let page = 1;
    let totalPages = 1;
    let total = 0;
    do {
      if (!isCurrent() || controller.signal.aborted) return;
      const response = await requestWishlist(
        controller,
        accessToken,
        userId,
        `?page=${page}&limit=100&locale=${locale}`,
      );
      const result: ProductPage = await response.json();
      if (
        !Array.isArray(result?.data) ||
        result.page !== page ||
        !Number.isSafeInteger(result.totalPages) ||
        result.totalPages < 0 ||
        !Number.isSafeInteger(result.total) ||
        result.total < 0
      ) {
        throw new Error('Invalid wishlist page');
      }
      for (const product of result.data) byId.set(product.id, product);
      total = result.total;
      totalPages = result.totalPages;
      page += 1;
    } while (page <= totalPages);

    if (!isCurrent() || controller.signal.aborted) return;
    const reservedSet = new Set(reserved.map((id) => id.toLowerCase()));
    await confirmGuestFavorites(
      userId,
      new Set(
        [...byId.keys()]
          .map((id) => id.toLowerCase())
          .filter((id) => reservedSet.has(id)),
      ),
      () => isCurrent() && !controller.signal.aborted,
    );
    if (!isCurrent() || controller.signal.aborted) return;
    useAccountFavoritesStore.setState({
      key,
      userId,
      locale,
      products: [...byId.values()],
      total,
      complete: true,
      busy: false,
      retryAt: null,
      retryRemoval: null,
      error: null,
    });
  } catch (error) {
    if (!isCurrent() || controller.signal.aborted) return;
    const status =
      error instanceof Error
        ? (error as Error & { status?: number }).status
        : undefined;
    const retryAfter =
      error instanceof Error
        ? (error as Error & { retryAfter?: number | null }).retryAfter
        : null;
    useAccountFavoritesStore.setState({
      key,
      userId,
      locale,
      products: null,
      total: null,
      complete: false,
      busy: false,
      retryAt:
        retryAfter !== null && retryAfter !== undefined
          ? Date.now() + retryAfter
          : null,
      retryRemoval: null,
      error:
        status === 401
          ? 'sessionExpired'
          : retryAfter !== null && retryAfter !== undefined
            ? 'rateLimited'
            : 'mergeError',
    });
  } finally {
    if (activeRequest?.controller === controller) activeRequest = null;
  }
}

export function useAccountFavorites(enabled: boolean) {
  const auth = useAuthStore();
  const state = useAccountFavoritesStore();
  const language = useLocale();
  const locale = isLocale(language) ? language : routing.defaultLocale;

  useEffect(() => {
    if (!enabled || !auth.user?.id || !auth.accessToken) {
      activeRequest?.controller.abort();
      activeRequest = null;
      useAccountFavoritesStore.setState(initial);
      return;
    }
    const userId = auth.user.id;
    const accessToken = auth.accessToken;
    const isCurrent = () => {
      const snapshot = currentAuthSnapshot({
        isInitialized: auth.isInitialized,
        user: { id: userId },
        accessToken,
      });
      return Boolean(
        snapshot?.isInitialized &&
        snapshot.user?.id === userId &&
        snapshot.accessToken === accessToken,
      );
    };
    void synchronize(userId, accessToken, locale, isCurrent);
  }, [enabled, auth.user?.id, auth.accessToken, auth.isInitialized, locale]);

  const current =
    enabled &&
    auth.user?.id &&
    state.userId === auth.user.id &&
    state.locale === locale;

  async function change(productId: string, method: 'PUT' | 'DELETE') {
    if (
      !enabled ||
      !auth.user ||
      !auth.accessToken ||
      !state.complete ||
      state.busy
    )
      return;
    const userId = auth.user.id;
    const accessToken = auth.accessToken;
    const controller = new AbortController();
    useAccountFavoritesStore.setState({
      busy: true,
      error: null,
      retryRemoval: method === 'DELETE' ? productId : null,
    });
    try {
      await requestWishlist(
        controller,
        accessToken,
        userId,
        `/${encodeURIComponent(productId)}`,
        method,
      );
      const snapshot = currentAuthSnapshot(auth);
      if (
        snapshot?.isInitialized &&
        snapshot.user?.id === userId &&
        snapshot.accessToken === accessToken
      ) {
        if (method === 'PUT') {
          await synchronize(
            userId,
            accessToken,
            locale,
            () => {
              const currentSnapshot = currentAuthSnapshot(auth);
              return Boolean(
                currentSnapshot?.isInitialized &&
                currentSnapshot.user?.id === userId &&
                currentSnapshot.accessToken === accessToken,
              );
            },
            true,
          );
        } else {
          useAccountFavoritesStore.setState((current) => ({
            ...current,
            products: (current.products ?? []).filter(
              (product) => product.id !== productId,
            ),
            total: Math.max(0, (current.total ?? 0) - 1),
            busy: false,
          }));
        }
      }
    } catch (error) {
      const snapshot = currentAuthSnapshot(auth);
      if (
        snapshot?.isInitialized &&
        snapshot.user?.id === userId &&
        snapshot.accessToken === accessToken
      ) {
        const status =
          error instanceof Error
            ? (error as Error & { status?: number }).status
            : undefined;
        useAccountFavoritesStore.setState({
          busy: false,
          error:
            status === 401
              ? 'sessionExpired'
              : method === 'DELETE'
                ? 'removeError'
                : 'saveError',
          retryRemoval: method === 'DELETE' ? productId : null,
        });
      }
    }
  }

  return {
    userId: enabled ? auth.user?.id : undefined,
    products: current ? state.products : null,
    total: current ? state.total : null,
    complete: Boolean(current && state.complete),
    busy: !current || state.busy,
    retryAt: current ? state.retryAt : null,
    coolingDown: Boolean(current && state.retryAt),
    retryRemoval: current ? state.retryRemoval : null,
    error: current ? state.error : null,
    retry: () => {
      if (!enabled || !auth.user?.id || !auth.accessToken) return;
      void synchronize(auth.user.id, auth.accessToken, locale, () => {
        const snapshot = currentAuthSnapshot(auth);
        return Boolean(
          snapshot?.isInitialized &&
          snapshot.user?.id === auth.user?.id &&
          snapshot.accessToken === auth.accessToken,
        );
      });
    },
    change,
  };
}
