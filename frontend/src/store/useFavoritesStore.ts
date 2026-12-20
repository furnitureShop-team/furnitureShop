'use client';

import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import { useAuthStore } from './useAuthStore';

export const FAVORITES_STORAGE_KEY = 'furniture_favorites';

interface GuestFavorites {
  productIds: string[];
  mergeOwners?: Record<string, string>;
}

interface FavoritesState extends GuestFavorites {
  toggle: (productId: string) => void;
  remove: (productId: string) => void;
}

function isProductId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
}

function readGuestFavorites(saved: unknown): GuestFavorites {
  if (!saved || typeof saved !== 'object') return { productIds: [] };
  const productIds = Array.isArray(
    (saved as { productIds?: unknown }).productIds,
  )
    ? [
        ...new Set(
          (saved as { productIds: unknown[] }).productIds.filter(isProductId),
        ),
      ]
    : [];
  const owners =
    'mergeOwners' in saved &&
    saved.mergeOwners &&
    typeof saved.mergeOwners === 'object'
      ? saved.mergeOwners
      : {};
  return {
    productIds,
    mergeOwners: Object.fromEntries(
      Object.entries(owners).filter(
        ([id, owner]) => productIds.includes(id) && typeof owner === 'string',
      ),
    ),
  };
}

function readSnapshot(): GuestFavorites | undefined {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return { productIds: [], mergeOwners: {} };
    const parsed = JSON.parse(raw) as {
      state?: unknown;
      version?: number;
    };
    if (parsed.version !== undefined && parsed.version !== 1) return undefined;
    return readGuestFavorites(parsed.state);
  } catch {
    return undefined;
  }
}

const storage: PersistStorage<GuestFavorites> = {
  getItem() {
    const state = readSnapshot();
    return state ? { state, version: 1 } : null;
  },
  setItem(name, value) {
    try {
      window.localStorage.setItem(
        name,
        JSON.stringify({ state: value.state, version: 1 }),
      );
    } catch {
      // The in-memory store remains usable when browser storage is blocked.
    }
  },
  removeItem(name) {
    try {
      window.localStorage.removeItem(name);
    } catch {
      // The in-memory store remains usable when browser storage is blocked.
    }
  },
};

async function withFavoritesLock<T>(work: (locked: boolean) => T): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return await navigator.locks.request(FAVORITES_STORAGE_KEY, () =>
      work(true),
    );
  }
  return await Promise.resolve(work(false));
}

export const useFavoritesStore = create<FavoritesState>()(
  persist(
    (set, get) => ({
      productIds: [],
      mergeOwners: {},
      toggle: (productId) => {
        if (!isProductId(productId) || !canUseGuestFavorites()) return;
        void withFavoritesLock((locked) => {
          const snapshot = readSnapshot();
          const latest =
            snapshot && locked
              ? snapshot
              : {
                  productIds: get().productIds,
                  mergeOwners: get().mergeOwners,
                };
          const exists = latest.productIds.includes(productId);
          const mergeOwners = { ...latest.mergeOwners };
          if (exists) {
            delete mergeOwners[productId];
          }
          set({
            productIds: exists
              ? latest.productIds.filter((id) => id !== productId)
              : [...new Set([...latest.productIds, productId])],
            mergeOwners,
          });
        });
      },
      remove: (productId) => {
        if (!canUseGuestFavorites()) return;
        void withFavoritesLock((locked) => {
          const snapshot = readSnapshot();
          const latest =
            snapshot && locked
              ? snapshot
              : {
                  productIds: get().productIds,
                  mergeOwners: get().mergeOwners,
                };
          const mergeOwners = { ...latest.mergeOwners };
          delete mergeOwners[productId];
          set({
            productIds: latest.productIds.filter((id) => id !== productId),
            mergeOwners,
          });
        });
      },
    }),
    {
      name: FAVORITES_STORAGE_KEY,
      version: 1,
      storage,
      partialize: (state) => ({
        productIds: state.productIds,
        mergeOwners: state.mergeOwners,
      }),
      merge: (saved, current) => ({
        ...current,
        ...readGuestFavorites(saved),
      }),
    },
  ),
);

export async function mergeGuestFavorites(
  userId: string,
  isCurrent: () => boolean,
  send: (productIds: string[]) => Promise<void>,
): Promise<string[]> {
  const reserved: string[] = [];
  await withFavoritesLock(async (locked) => {
    if (!isCurrent()) return;
    if (!locked && typeof navigator !== 'undefined' && navigator.locks) {
      throw new Error('Guest favorites reservation was not locked');
    }
    const snapshot = readSnapshot() ?? {
      productIds: useFavoritesStore.getState().productIds,
      mergeOwners: useFavoritesStore.getState().mergeOwners,
    };
    const candidates = snapshot.productIds.filter(
      (id) =>
        !snapshot.mergeOwners?.[id] || snapshot.mergeOwners[id] === userId,
    );
    if (!candidates.length) return;

    const mergeOwners = { ...snapshot.mergeOwners };
    for (const id of candidates) mergeOwners[id] = userId;
    useFavoritesStore.setState({
      productIds: snapshot.productIds,
      mergeOwners,
    });

    for (
      let index = 0;
      index < candidates.length && isCurrent();
      index += 100
    ) {
      const batch = candidates.slice(index, index + 100);
      reserved.push(...batch);
      await send(batch);
    }
  });
  return reserved;
}

export async function confirmGuestFavorites(
  userId: string,
  confirmed: Set<string>,
  isCurrent: () => boolean,
) {
  await withFavoritesLock((locked) => {
    if (!isCurrent() || !locked) return;
    const snapshot = readSnapshot();
    if (!snapshot) return;
    const mergeOwners = { ...snapshot.mergeOwners };
    const productIds = snapshot.productIds.filter((id) => {
      if (mergeOwners[id] === userId && confirmed.has(id.toLowerCase())) {
        delete mergeOwners[id];
        return false;
      }
      return true;
    });
    useFavoritesStore.setState({ productIds, mergeOwners });
  });
}

export function useGuestFavoritesStatus() {
  const [hydrated, setHydrated] = useState(false);
  const initialized = useAuthStore((state) => state.isInitialized);
  const signedIn = useAuthStore((state) => state.user !== null);

  useEffect(() => {
    const persistStore = (
      useFavoritesStore as typeof useFavoritesStore & {
        persist?: {
          hasHydrated: () => boolean;
          onFinishHydration: (callback: () => void) => () => void;
          rehydrate?: () => Promise<unknown>;
        };
      }
    ).persist;
    if (!persistStore) return;
    let active = true;
    let unsubscribe = () => {};
    const onHydrated = () => {
      if (active) setHydrated(true);
    };
    if (persistStore.hasHydrated()) queueMicrotask(onHydrated);
    else unsubscribe = persistStore.onFinishHydration(onHydrated);
    const onStorage = (event: StorageEvent) => {
      if (event.key === FAVORITES_STORAGE_KEY || event.key === null) {
        void persistStore.rehydrate?.();
        setHydrated(true);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  if (!hydrated || !initialized) return 'loading';
  return signedIn ? 'account' : 'guest';
}

export function canUseGuestFavorites() {
  const auth = useAuthStore.getState();
  const persistStore = (
    useFavoritesStore as typeof useFavoritesStore & {
      persist?: { hasHydrated: () => boolean };
    }
  ).persist;
  return (
    (persistStore?.hasHydrated() ?? false) && auth.isInitialized && !auth.user
  );
}
