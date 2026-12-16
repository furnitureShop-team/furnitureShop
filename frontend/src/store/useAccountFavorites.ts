import { useEffect } from 'react';
import { useLocale } from 'next-intl';
import { create } from 'zustand';
import { isLocale, routing, type Locale } from '@/i18n/routing';
import { retryAfterMilliseconds } from '@/lib/retryAfter';
import type { Product, ProductPage } from '@/types/product';
import { useAuthStore, type WishlistSession } from './useAuthStore';
import {
  confirmGuestFavorites,
  mergeGuestFavorites,
  removeAccountFavorite,
  useFavoritesStore,
} from './useFavoritesStore';

export const FAVORITES_PAGE_SIZE = 25;
const API_PAGE_SIZE = 100;
type FavoritesError =
  | 'loadError'
  | 'saveError'
  | 'removeError'
  | 'mergeError'
  | 'sessionExpired'
  | 'rateLimited';

interface AccountFavorites {
  session: WishlistSession | null;
  locale: Locale | null;
  products: Product[] | null;
  total: number | null;
  complete: boolean;
  busy: boolean;
  waitingForPage: boolean;
  retryAt: number | null;
  retryRemoval: string | null;
  error: FavoritesError | null;
}

const initial: AccountFavorites = {
  session: null,
  locale: null,
  products: null,
  total: null,
  complete: false,
  busy: false,
  waitingForPage: false,
  retryAt: null,
  retryRemoval: null,
  error: null,
};

const useAccountFavoritesStore = create<AccountFavorites>(() => initial);
const update = useAccountFavoritesStore.setState;

function selectSession(state: ReturnType<typeof useAuthStore.getState>) {
  const session = state.wishlistSession;
  return state.isInitialized && session && state.user === session.user
    ? session
    : null;
}

class WishlistHttpError extends Error {
  readonly retryAfter: number | null;

  constructor(
    readonly status: number,
    headers: Headers,
    readonly mergeDeadlineRejected = false,
  ) {
    super(`Wishlist request failed (${status})`);
    this.retryAfter =
      status === 429
        ? retryAfterMilliseconds(headers.get('Retry-After'))
        : null;
  }
}

function reportError(
  session: WishlistSession,
  error: unknown,
  fallback: FavoritesError,
  retryRemoval: string | null = null,
) {
  const expired = error instanceof WishlistHttpError && error.status === 401;
  const retryAfter =
    error instanceof WishlistHttpError ? error.retryAfter : null;
  const retryAt = retryAfter === null ? null : Date.now() + retryAfter;
  update({
    error: expired
      ? 'sessionExpired'
      : retryAt !== null
        ? 'rateLimited'
        : fallback,
    retryAt,
    retryRemoval,
  });
  if (retryAt === null) return;

  function releaseCooldown() {
    const current = useAccountFavoritesStore.getState();
    if (current.session !== session || current.retryAt !== retryAt) return;
    const remaining = retryAt! - Date.now();
    if (remaining <= 0) update({ retryAt: null });
    else setTimeout(releaseCooldown, Math.min(remaining, 2_147_483_647));
  }
  releaseCooldown();
}

interface Operation {
  request: (
    path: string,
    method?: 'GET' | 'PUT' | 'DELETE' | 'POST',
    body?: { productIds: string[]; deadline: number },
  ) => Promise<Response>;
  isCurrent: () => boolean;
  signal: AbortSignal;
}

function run(
  session: WishlistSession,
  locale: Locale,
  work: (operation: Operation) => Promise<void>,
) {
  if (selectSession(useAuthStore.getState()) !== session) return;
  const previous = useAccountFavoritesStore.getState();
  if (previous.busy && previous.session === session) return;

  const controller = new AbortController();
  const isCurrent = () =>
    !controller.signal.aborted &&
    selectSession(useAuthStore.getState()) === session;
  const unsubscribe = useAuthStore.subscribe(() => {
    if (isCurrent()) return;
    controller.abort();
    if (useAccountFavoritesStore.getState().session === session)
      update(initial);
  });

  const request: Operation['request'] = async (path, method = 'GET', body) => {
    if (!isCurrent())
      throw new DOMException('Wishlist session changed', 'AbortError');
    const response = await fetch(`/api/wishlist${path}`, {
      method,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) {
      // Only the merge handler's specific pre-insertion conflict settles
      // this attempt. Other errors may arrive after the server has written.
      const rejection: unknown =
        method === 'POST' && path === '/merge' && response.status === 409
          ? await response.json().catch(() => null)
          : null;
      const mergeDeadlineRejected =
        rejection !== null &&
        typeof rejection === 'object' &&
        'message' in rejection &&
        rejection.message ===
          'Wishlist merge deadline is outside the allowed window';
      throw new WishlistHttpError(
        response.status,
        response.headers,
        mergeDeadlineRejected,
      );
    }
    return response;
  };

  update({
    ...(previous.session !== session || previous.locale !== locale
      ? initial
      : {}),
    session,
    locale,
    busy: true,
    error: null,
    retryAt: null,
    retryRemoval: null,
  });

  void work({ request, isCurrent, signal: controller.signal }).finally(() => {
    unsubscribe();
    if (isCurrent()) update({ busy: false, waitingForPage: false });
  });
}

async function waitForRetry(delay: number, signal: AbortSignal) {
  const deadline = Date.now() + delay;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => {
          signal.removeEventListener('abort', cancel);
          resolve();
        },
        Math.min(deadline - Date.now(), 2_147_483_647),
      );
      function cancel() {
        clearTimeout(timer);
        reject(signal.reason);
      }
      signal.addEventListener('abort', cancel, { once: true });
    });
  }
}

async function readPage(operation: Operation, locale: Locale, page: number) {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(API_PAGE_SIZE),
    locale,
  });
  const path = `?${query}`;
  let response: Response;
  try {
    response = await operation.request(path);
  } catch (error) {
    if (
      !(error instanceof WishlistHttpError) ||
      error.retryAfter === null ||
      !operation.isCurrent()
    )
      throw error;
    update({ waitingForPage: true });
    try {
      await waitForRetry(error.retryAfter, operation.signal);
      response = await operation.request(path);
    } finally {
      if (operation.isCurrent()) update({ waitingForPage: false });
    }
  }
  const result: ProductPage = await response.json();
  if (
    !Array.isArray(result?.data) ||
    result.page !== page ||
    !Number.isSafeInteger(result.totalPages) ||
    result.totalPages < 0 ||
    !Number.isSafeInteger(result.total) ||
    result.total < 0 ||
    result.data.some((product) => typeof product?.id !== 'string')
  )
    throw new Error('Invalid wishlist page');
  return result;
}

function synchronize(session: WishlistSession, locale: Locale, retry = false) {
  const current = useAccountFavoritesStore.getState();
  if (
    current.session === session &&
    current.locale === locale &&
    (!retry || current.retryAt)
  )
    return;
  if (!useFavoritesStore.persist.hasHydrated()) return;

  run(session, locale, async (operation) => {
    const { request, isCurrent } = operation;
    let reserved = new Set<string>();
    let mergeError: { cause: unknown } | null = null;
    try {
      await mergeGuestFavorites(
        session.user.id,
        isCurrent,
        (ids) => {
          reserved = new Set(ids);
        },
        async (productIds, deadline) => {
          try {
            await request('/merge', 'POST', { productIds, deadline });
          } catch (error) {
            if (
              error instanceof WishlistHttpError &&
              error.mergeDeadlineRejected
            ) {
              return error;
            }
            throw error;
          }
        },
      );
    } catch (cause) {
      if (!isCurrent()) return;
      if (cause instanceof WishlistHttpError && cause.status === 401) {
        reportError(session, cause, 'mergeError');
        return;
      }
      mergeError = { cause };
    }

    try {
      const byId = new Map<string, Product>();
      let page = 1;
      let totalPages: number;
      let complete = false;
      do {
        const result = await readPage(operation, locale, page);
        if (!isCurrent()) return;
        for (const product of result.data) byId.set(product.id, product);
        totalPages = result.totalPages;
        complete = page >= totalPages && byId.size === result.total;
        update({ products: [...byId.values()], total: result.total, complete });
        const confirmed = new Set(
          result.data
            .map(({ id }) => id.toLowerCase())
            .filter((id) => reserved.has(id)),
        );
        if (confirmed.size) {
          try {
            // The merge response reports a count only.
            await confirmGuestFavorites(session.user.id, confirmed, isCurrent);
          } catch (cause) {
            mergeError ??= { cause };
          }
        }
      } while (isCurrent() && ++page <= totalPages);

      if (isCurrent()) {
        if (!complete) update({ error: 'loadError' });
        else if (mergeError)
          reportError(session, mergeError.cause, 'mergeError');
      }
    } catch (error) {
      if (isCurrent()) reportError(session, error, 'loadError');
    }
  });
}

function changeFavorite(
  session: WishlistSession,
  locale: Locale,
  productId: string,
  method: 'PUT' | 'DELETE',
  retryRemoval = false,
) {
  const current = useAccountFavoritesStore.getState();
  if (
    current.session !== session ||
    current.locale !== locale ||
    !current.products ||
    !current.complete ||
    current.retryAt ||
    (!retryRemoval && current.error && current.error !== 'mergeError')
  )
    return;

  run(session, locale, async (operation) => {
    const { request, isCurrent } = operation;
    const path = `/${encodeURIComponent(productId)}`;
    try {
      if (method === 'DELETE') {
        await removeAccountFavorite(
          session.user.id,
          productId,
          isCurrent,
          async (deadline) => {
            const query =
              deadline === undefined ? '' : `?mergeDeadline=${deadline}`;
            await request(path + query, 'DELETE');
          },
        );
        if (!isCurrent()) return;
        const products = current.products!.filter(({ id }) => id !== productId);
        update({ products, total: Math.max(0, (current.total ?? 0) - 1) });
      } else {
        await request(path, 'PUT');
        if (!isCurrent()) return;
        // A new item sorts first. Refresh only that page for its localized
        // record and count, and retain the rest of the resolved list.
        const first = await readPage(operation, locale, 1);
        if (!isCurrent()) return;
        const known = new Map(
          first.data.map((product) => [product.id, product]),
        );
        for (const product of current.products!) {
          if (!known.has(product.id)) known.set(product.id, product);
        }
        const complete = known.size >= first.total && known.has(productId);
        update({
          products: [...known.values()].slice(0, first.total),
          total: first.total,
          complete,
        });
        if (first.data.some(({ id }) => id === productId)) {
          await confirmGuestFavorites(
            session.user.id,
            new Set([productId.toLowerCase()]),
            isCurrent,
          );
        }
        if (!complete && isCurrent()) update({ error: 'loadError' });
      }
      if (isCurrent() && current.error === 'mergeError')
        update({ error: current.error });
    } catch (error) {
      if (isCurrent()) {
        reportError(
          session,
          error,
          method === 'DELETE' ? 'removeError' : 'saveError',
          method === 'DELETE' ? productId : null,
        );
      }
    }
  });
}

export function useAccountFavorites(enabled: boolean) {
  const language = useLocale();
  const locale = isLocale(language) ? language : routing.defaultLocale;
  const session = useAuthStore(selectSession);
  const state = useAccountFavoritesStore();

  useEffect(() => {
    if (enabled && session) synchronize(session, locale);
    else if (
      !selectSession(useAuthStore.getState()) &&
      useAccountFavoritesStore.getState().session
    ) {
      update(initial);
    }
  }, [enabled, session, locale, state.busy]);

  const current =
    enabled && session && state.session === session && state.locale === locale;
  const visible = current && state.error !== 'sessionExpired';
  return {
    userId: enabled ? session?.user.id : undefined,
    products: visible ? state.products : null,
    total: visible ? state.total : null,
    complete: Boolean(visible && state.complete),
    busy: !current || state.busy,
    waitingForPage: Boolean(current && state.waitingForPage),
    coolingDown: Boolean(current && state.retryAt),
    error: current ? state.error : null,
    retry: () => {
      if (!enabled || !session) return;
      if (current && state.retryRemoval) {
        changeFavorite(session, locale, state.retryRemoval, 'DELETE', true);
      } else {
        synchronize(session, locale, true);
      }
    },
    change: (productId: string, method: 'PUT' | 'DELETE') => {
      if (enabled && session)
        changeFavorite(session, locale, productId, method);
    },
  };
}
