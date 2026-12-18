import { isAxiosError } from 'axios';
import { useEffect, useRef, useState } from 'react';
import type { Locale } from '@/i18n/routing';
import { getPublicProductById } from '@/lib/cartProductApi';
import { retryAfterMilliseconds } from '@/lib/retryAfter';
import { useAuthStore } from '@/store/useAuthStore';
import {
  canUseGuestFavorites,
  useFavoritesStore,
} from '@/store/useFavoritesStore';
import type { Product } from '@/types/product';

const maxConcurrentLookups = 4;

export interface FavoriteLookup {
  status: 'loading' | 'ready' | 'error';
  product?: Product | null;
}

interface LookupSnapshot {
  entries: ReadonlyMap<string, FavoriteLookup>;
  rateLimit: 'waiting' | 'retry' | null;
}

export interface LookupActions {
  retry: () => void;
  refresh: (id: string) => void;
  canCheckStock: () => boolean;
  reportRateLimit: (error: unknown) => void;
  updateProduct: (id: string, product: Product | null) => void;
}

// The list is mounted separately for each locale and guest session.
export function useFavoriteProducts(locale: Locale) {
  const [snapshot, setSnapshot] = useState<LookupSnapshot>({
    entries: new Map(),
    rateLimit: null,
  });
  const actions = useRef<LookupActions | null>(null);

  useEffect(() => {
    const entries = new Map<string, FavoriteLookup>();
    const requests = new Map<string, AbortController>();
    let ids = new Set(useFavoritesStore.getState().productIds);
    let retryAt: number | null = null;
    let cooldown: ReturnType<typeof setTimeout> | undefined;

    function publish() {
      setSnapshot({
        entries: new Map(entries),
        rateLimit:
          retryAt === null ? null : Date.now() < retryAt ? 'waiting' : 'retry',
      });
    }

    function updateCooldown() {
      clearTimeout(cooldown);
      const delay = (retryAt ?? 0) - Date.now();
      if (delay > 0) {
        cooldown = setTimeout(updateCooldown, Math.min(delay, 2_147_483_647));
      }
      publish();
    }

    function reportRateLimit(error: unknown) {
      if (!isAxiosError(error) || error.response?.status !== 429) return;
      const header = error.response.headers['retry-after'];
      const delay = retryAfterMilliseconds(
        typeof header === 'string' ? header : null,
      );
      retryAt = Math.max(retryAt ?? 0, Date.now() + delay);
      updateCooldown();
    }

    async function load(id: string, request: AbortController) {
      try {
        const product = await getPublicProductById(id, locale, request.signal);
        if (!request.signal.aborted)
          entries.set(id, { status: 'ready', product });
      } catch (error) {
        if (request.signal.aborted) return;
        entries.set(id, { ...entries.get(id), status: 'error' });
        reportRateLimit(error);
      } finally {
        if (!request.signal.aborted) {
          requests.delete(id);
          publish();
          pump();
        }
      }
    }

    function pump() {
      if (retryAt !== null || !canUseGuestFavorites()) return;
      for (const id of ids) {
        if (requests.size >= maxConcurrentLookups) break;
        const entry = entries.get(id);
        if (requests.has(id) || (entry && entry.status !== 'loading')) continue;
        const request = new AbortController();
        requests.set(id, request);
        void load(id, request);
      }
    }

    actions.current = {
      retry() {
        if (retryAt !== null && Date.now() < retryAt) return;
        retryAt = null;
        for (const [id, entry] of entries) {
          if (entry.status === 'error') {
            entries.set(id, { ...entry, status: 'loading' });
          }
        }
        publish();
        pump();
      },
      refresh(id) {
        if (retryAt !== null || !ids.has(id) || requests.has(id)) return;
        const entry = entries.get(id);
        if (!entry || entry.status === 'loading') return;
        entries.set(id, { ...entry, status: 'loading' });
        publish();
        pump();
      },
      canCheckStock: () => retryAt === null || Date.now() >= retryAt,
      reportRateLimit,
      updateProduct(id, product) {
        if (!ids.has(id)) return;
        entries.set(id, { status: 'ready', product });
        publish();
      },
    };

    const unsubscribe = useFavoritesStore.subscribe((state, previous) => {
      if (state.productIds === previous.productIds) return;
      ids = new Set(state.productIds);
      for (const [id, request] of requests) {
        if (ids.has(id)) continue;
        request.abort();
        requests.delete(id);
      }
      let removedEntry = false;
      for (const id of entries.keys()) {
        if (!ids.has(id)) {
          entries.delete(id);
          removedEntry = true;
        }
      }
      if (removedEntry) publish();
      pump();
    });
    const unsubscribeAuth = useAuthStore.subscribe((state, previous) => {
      if (
        state.user === previous.user &&
        state.isInitialized === previous.isInitialized
      )
        return;
      if (canUseGuestFavorites()) {
        pump();
        return;
      }
      for (const request of requests.values()) request.abort();
      requests.clear();
      entries.clear();
      publish();
    });

    pump();
    return () => {
      actions.current = null;
      unsubscribe();
      unsubscribeAuth();
      clearTimeout(cooldown);
      for (const request of requests.values()) request.abort();
    };
  }, [locale]);

  return { ...snapshot, actions };
}
