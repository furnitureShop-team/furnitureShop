'use client';

import { useEffect } from 'react';
import axios, { type AxiosRequestConfig } from 'axios';
import axiosApi, { isRefreshTokenRotation } from '@/axios';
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
type RetryMethod = 'PUT' | 'DELETE' | null;

interface AccountFavoritesState {
  key: string | null;
  userId: string | null;
  locale: Locale | null;
  loadedAccessToken: string | null;
  products: Product[] | null;
  total: number | null;
  complete: boolean;
  busy: boolean;
  retryAt: number | null;
  retryRemoval: string | null;
  retryMethod: RetryMethod;
  error: FavoritesError | null;
}

const initial: AccountFavoritesState = {
  key: null,
  userId: null,
  locale: null,
  loadedAccessToken: null,
  products: null,
  total: null,
  complete: false,
  busy: false,
  retryAt: null,
  retryRemoval: null,
  retryMethod: null,
  error: null,
};

const useAccountFavoritesStore = create<AccountFavoritesState>(() => initial);
let activeRequest: {
  key: string;
  kind: 'load' | 'mutation';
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
  try {
    const response = await axiosApi.request({
      url: `/wishlist${path}`,
      method,
      data: body,
      timeout: 15_000,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      expectedAccountId: userId,
    } as AxiosRequestConfig & { expectedAccountId: string });
    return response;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status) {
      const status = error.response.status;
      const retryAfterHeader =
        typeof error.response.headers.get === 'function'
          ? error.response.headers.get('Retry-After')
          : null;
      const retryAfter =
        status === 429
          ? retryAfterMilliseconds(
              typeof retryAfterHeader === 'string' ? retryAfterHeader : null,
            )
          : null;
      const typed = new Error(`Wishlist request failed (${status})`);
      Object.assign(typed, { status, retryAfter });
      throw typed;
    }
    throw error;
  }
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
  if (!force && current.key === key) {
    if (
      current.busy &&
      activeRequest?.key === key &&
      !activeRequest.controller.signal.aborted &&
      (activeRequest.kind === 'mutation' ||
        activeRequest.accessToken === accessToken ||
        isRefreshTokenRotation(userId, activeRequest.accessToken, accessToken))
    ) {
      return;
    }
    if (
      current.complete &&
      (current.loadedAccessToken === accessToken || current.retryMethod)
    ) {
      return;
    }
  }

  activeRequest?.controller.abort();
  const controller = new AbortController();
  activeRequest = { key, kind: 'load', controller, accessToken };
  const isCurrentLoad = () => {
    const token = currentAuthSnapshot()?.accessToken;
    return (
      isCurrent() &&
      activeRequest?.controller === controller &&
      !controller.signal.aborted &&
      (token === accessToken ||
        (typeof token === 'string' &&
          isRefreshTokenRotation(userId, accessToken, token)))
    );
  };
  useAccountFavoritesStore.setState({
    key,
    userId,
    locale,
    loadedAccessToken: null,
    products: null,
    total: null,
    complete: false,
    busy: true,
    retryAt: null,
    retryRemoval: null,
    retryMethod: null,
    error: null,
  });

  try {
    const reserved = await mergeGuestFavorites(
      userId,
      isCurrentLoad,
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
      if (!isCurrentLoad()) return;
      const response = await requestWishlist(
        controller,
        accessToken,
        userId,
        `?page=${page}&limit=100&locale=${locale}`,
      );
      const result = response.data as ProductPage;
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

    if (!isCurrentLoad()) return;
    const reservedSet = new Set(reserved.map((id) => id.toLowerCase()));
    await confirmGuestFavorites(
      userId,
      new Set(
        [...byId.keys()]
          .map((id) => id.toLowerCase())
          .filter((id) => reservedSet.has(id)),
      ),
      isCurrentLoad,
    );
    if (!isCurrentLoad()) return;
    useAccountFavoritesStore.setState({
      key,
      userId,
      locale,
      loadedAccessToken: currentAuthSnapshot()?.accessToken ?? accessToken,
      products: [...byId.values()],
      total,
      complete: true,
      busy: false,
      retryAt: null,
      retryRemoval: null,
      retryMethod: null,
      error: null,
    });
  } catch (error) {
    if (!isCurrentLoad()) return;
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
      loadedAccessToken: currentAuthSnapshot()?.accessToken ?? accessToken,
      products: null,
      total: null,
      complete: false,
      busy: false,
      retryAt:
        retryAfter !== null && retryAfter !== undefined
          ? Date.now() + retryAfter
          : null,
      retryRemoval: null,
      retryMethod: null,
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
    if (!auth.isInitialized || !auth.user?.id || !auth.accessToken) {
      activeRequest?.controller.abort();
      activeRequest = null;
      useAccountFavoritesStore.setState(initial);
      return;
    }
    // A consumer can mount before its local hydration completes. The shared
    // account state belongs to the session, not to that individual consumer.
    if (!enabled) return;
    const userId = auth.user.id;
    const accessToken = auth.accessToken;
    const isCurrent = () => {
      const snapshot = currentAuthSnapshot({
        isInitialized: auth.isInitialized,
        user: { id: userId },
        accessToken,
      });
      return Boolean(snapshot?.isInitialized && snapshot.user?.id === userId);
    };
    void synchronize(userId, accessToken, locale, isCurrent);
  }, [enabled, auth.user?.id, auth.accessToken, auth.isInitialized, locale]);

  const current =
    enabled &&
    auth.user?.id &&
    state.userId === auth.user.id &&
    state.locale === locale;

  async function change(productId: string, method: 'PUT' | 'DELETE') {
    const stored = useAccountFavoritesStore.getState();
    const session = currentAuthSnapshot(auth);
    if (
      !enabled ||
      !auth.user?.id ||
      !session?.isInitialized ||
      session.user?.id !== auth.user.id ||
      !session.accessToken ||
      stored.key !== `${auth.user.id}:${locale}` ||
      !stored.complete ||
      stored.busy
    )
      return;
    const userId = auth.user.id;
    const accessToken = session.accessToken;
    const controller = new AbortController();
    activeRequest = {
      key: `${userId}:${locale}`,
      kind: 'mutation',
      controller,
      accessToken,
    };
    useAccountFavoritesStore.setState({
      busy: true,
      error: null,
      retryRemoval: method === 'DELETE' ? productId : null,
      retryMethod: method,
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
        activeRequest?.controller === controller &&
        snapshot?.isInitialized &&
        snapshot.user?.id === userId &&
        snapshot.accessToken
      ) {
        // A token rotation must not cancel an already-sent mutation. Re-read
        // the server only after that mutation has completed.
        if (method === 'PUT' || snapshot.accessToken !== accessToken) {
          await synchronize(
            userId,
            snapshot.accessToken,
            locale,
            () => {
              const currentSnapshot = currentAuthSnapshot(auth);
              return Boolean(
                currentSnapshot?.isInitialized &&
                currentSnapshot.user?.id === userId,
              );
            },
            true,
          );
        } else {
          useAccountFavoritesStore.setState((current) => ({
            ...current,
            loadedAccessToken: snapshot.accessToken,
            products: (current.products ?? []).filter(
              (product) => product.id !== productId,
            ),
            total: Math.max(0, (current.total ?? 0) - 1),
            busy: false,
            retryRemoval: null,
            retryMethod: null,
            error: null,
          }));
        }
      }
    } catch (error) {
      const snapshot = currentAuthSnapshot(auth);
      if (
        activeRequest?.controller === controller &&
        snapshot?.isInitialized &&
        snapshot.user?.id === userId
      ) {
        const status =
          error instanceof Error
            ? (error as Error & { status?: number }).status
            : undefined;
        useAccountFavoritesStore.setState({
          busy: false,
          complete: true,
          loadedAccessToken: snapshot.accessToken,
          error:
            status === 401
              ? 'sessionExpired'
              : method === 'DELETE'
                ? 'removeError'
                : 'saveError',
          retryRemoval: productId,
          retryMethod: method,
        });
      }
    } finally {
      if (activeRequest?.controller === controller) {
        activeRequest = null;
        const snapshot = currentAuthSnapshot(auth);
        if (snapshot?.isInitialized && snapshot.user?.id === userId) {
          useAccountFavoritesStore.setState((current) => ({
            ...current,
            busy: false,
          }));
        }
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
    retryMethod: current ? state.retryMethod : null,
    error: current ? state.error : null,
    retry: () => {
      if (!enabled || !auth.user?.id || !auth.accessToken) return;
      const stored = useAccountFavoritesStore.getState();
      if (stored.key !== `${auth.user.id}:${locale}` || stored.busy) return;
      if (stored.retryRemoval && stored.retryMethod) {
        void change(stored.retryRemoval, stored.retryMethod);
        return;
      }
      void synchronize(
        auth.user.id,
        auth.accessToken,
        locale,
        () => {
          const snapshot = currentAuthSnapshot(auth);
          return Boolean(
            snapshot?.isInitialized && snapshot.user?.id === auth.user?.id,
          );
        },
        true,
      );
    },
    change,
  };
}
