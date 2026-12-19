import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import { useAuthStore } from './useAuthStore';

export const FAVORITES_STORAGE_KEY = 'furniture_favorites';

interface GuestFavorites {
  productIds: string[];
  mergeOwners?: Record<string, string>;
  mergeDeadlines?: Record<string, number>;
}

interface FavoritesStore extends GuestFavorites {
  toggle: (productId: string) => void;
  remove: (productId: string) => void;
}

function isProductId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);
}

function readGuestIds(saved: unknown): string[] {
  if (!saved || typeof saved !== 'object' || !('productIds' in saved)) {
    return [];
  }
  return Array.isArray(saved.productIds)
    ? [...new Set(saved.productIds.filter(isProductId))]
    : [];
}

const wishlistId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function readGuestFavorites(saved: unknown): GuestFavorites {
  const productIds = readGuestIds(saved);
  if (!saved || typeof saved !== 'object') {
    return { productIds };
  }
  const owners = 'mergeOwners' in saved ? saved.mergeOwners : undefined;
  const deadlines =
    'mergeDeadlines' in saved ? saved.mergeDeadlines : undefined;
  const ids = new Set(productIds);
  const mergeOwners =
    owners && typeof owners === 'object'
      ? Object.fromEntries(
          Object.entries(owners).filter(
            ([id, owner]) =>
              wishlistId.test(id) && ids.has(id) && typeof owner === 'string',
          ),
        )
      : {};
  const mergeDeadlines =
    deadlines && typeof deadlines === 'object'
      ? Object.fromEntries(
          Object.entries(deadlines).filter(
            ([, value]) => Number.isSafeInteger(value) && value > 0,
          ),
        )
      : {};
  return { productIds, mergeOwners, mergeDeadlines };
}

function guestSnapshot({
  productIds,
  mergeOwners,
  mergeDeadlines,
}: GuestFavorites) {
  return {
    productIds,
    ...(mergeOwners && Object.keys(mergeOwners).length && { mergeOwners }),
    ...(mergeDeadlines &&
      Object.keys(mergeDeadlines).length && { mergeDeadlines }),
  };
}

function readSnapshot(name: string): GuestFavorites | undefined {
  try {
    const value = window.localStorage.getItem(name);
    if (value === null) return { productIds: [] };
    const snapshot = JSON.parse(value);
    if (
      (snapshot?.version !== undefined && snapshot.version !== 1) ||
      !Array.isArray(snapshot?.state?.productIds)
    ) {
      return undefined;
    }
    return readGuestFavorites(snapshot.state);
  } catch {
    return undefined;
  }
}

let storageWriteFailed = false;
let applyingStorageSnapshot = false;

const storage: PersistStorage<GuestFavorites> = {
  getItem(name) {
    const saved = readSnapshot(name);
    return saved ? { state: saved, version: 1 } : null;
  },
  setItem(name, value) {
    if (applyingStorageSnapshot) return;
    try {
      window.localStorage.setItem(name, JSON.stringify(value));
      storageWriteFailed = false;
    } catch {
      // The current tab can still use favorites when browser storage is blocked.
      storageWriteFailed = true;
    }
  },
  removeItem(name) {
    try {
      window.localStorage.removeItem(name);
    } catch {
      // Storage may be inaccessible.
    }
  },
};

function withFavoritesLock<T>(mutate: (locked: boolean) => T): T | Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return mutate(false);
  let acquired = false;
  return locks
    .request(FAVORITES_STORAGE_KEY, () => {
      acquired = true;
      return mutate(true);
    })
    .catch((error: unknown) => {
      if (acquired) throw error;
      return mutate(false);
    });
}

export const useFavoritesStore = create<FavoritesStore>()(
  persist(
    (set, get) => {
      function edit(productId: string, removeOnly: boolean) {
        if (!isProductId(productId)) return;
        void withFavoritesLock(() => {
          if (!canUseGuestFavorites()) return;
          const latest = currentGuestFavorites(get());
          if (latest.productIds.includes(productId)) {
            const mergeOwners = { ...latest.mergeOwners };
            delete mergeOwners[productId];
            set({
              ...latest,
              productIds: latest.productIds.filter((id) => id !== productId),
              mergeOwners,
            });
          } else if (!removeOnly) {
            set({
              ...latest,
              productIds: [...latest.productIds, productId],
              mergeOwners: latest.mergeOwners,
            });
          } else {
            syncFromStorage();
          }
        });
      }
      return {
        productIds: [],
        toggle: (id) => edit(id, false),
        remove: (id) => edit(id, true),
      };
    },
    {
      name: FAVORITES_STORAGE_KEY,
      version: 1,
      storage,
      partialize: (state) => guestSnapshot(state),
      merge: (saved, current) => {
        const { productIds, mergeOwners, mergeDeadlines } =
          readGuestFavorites(saved);
        return { ...current, productIds, mergeOwners, mergeDeadlines };
      },
    },
  ),
);

function currentGuestFavorites(current: GuestFavorites): GuestFavorites {
  const latest = !storageWriteFailed && readSnapshot(FAVORITES_STORAGE_KEY);
  return (
    latest || {
      productIds: current.productIds,
      mergeOwners: current.mergeOwners,
      mergeDeadlines: current.mergeDeadlines,
    }
  );
}

function readPersistedFavorites() {
  const latest = readSnapshot(FAVORITES_STORAGE_KEY);
  if (!latest || storageWriteFailed)
    throw new Error('Guest favorites storage is unavailable');
  return latest;
}

function publishSnapshot(snapshot: GuestFavorites) {
  applyingStorageSnapshot = true;
  try {
    useFavoritesStore.setState({
      productIds: snapshot.productIds,
      mergeOwners: snapshot.mergeOwners,
      mergeDeadlines: snapshot.mergeDeadlines,
    });
  } finally {
    applyingStorageSnapshot = false;
  }
}

function persistAccountSnapshot(snapshot: GuestFavorites) {
  window.localStorage.setItem(
    FAVORITES_STORAGE_KEY,
    JSON.stringify({ state: guestSnapshot(snapshot), version: 1 }),
  );
  publishSnapshot(snapshot);
}

function deadlineKey(userId: string, productId: string) {
  return `${userId}:${productId.toLowerCase()}`;
}

export function mergeGuestFavorites(
  userId: string,
  isCurrent: () => boolean,
  onReserved: (ids: string[]) => void,
  send: (productIds: string[], deadline: number) => Promise<Error | void>,
) {
  return withFavoritesLock(async (locked) => {
    if (!isCurrent()) return;
    const latest = readPersistedFavorites();
    const mergeOwners = { ...latest.mergeOwners };
    const candidates = latest.productIds.filter(
      (id) =>
        wishlistId.test(id) && (!mergeOwners[id] || mergeOwners[id] === userId),
    );
    if (!candidates.length) return;
    if (!locked) {
      throw new Error('Guest favorites cannot be reserved across tabs');
    }
    if (candidates.some((id) => !mergeOwners[id])) {
      for (const id of candidates) mergeOwners[id] = userId;
      persistAccountSnapshot({ ...latest, mergeOwners });
    }
    const ids = [...new Set(candidates.map((id) => id.toLowerCase()))];
    onReserved(ids);
    for (let offset = 0; offset < ids.length && isCurrent(); offset += 100) {
      const snapshot = readPersistedFavorites();
      const allowed = new Set(
        snapshot.productIds
          .filter((id) => snapshot.mergeOwners?.[id] === userId)
          .map((id) => id.toLowerCase()),
      );
      const batch = ids
        .slice(offset, offset + 100)
        .filter((id) => allowed.has(id));
      if (!batch.length) continue;

      const deadline = Date.now() + 20_000;
      const mergeDeadlines = { ...snapshot.mergeDeadlines };
      for (const id of batch) {
        const key = deadlineKey(userId, id);
        mergeDeadlines[key] = Math.max(mergeDeadlines[key] ?? 0, deadline);
      }
      persistAccountSnapshot({ ...snapshot, mergeDeadlines });
      // Keep the deadline if the transport fails or this tab closes. An
      // aborted request may still reach the server after the lock is released.
      const rejection = await send(batch, deadline);
      // A definitive rejection settles only this attempt. The previous
      // snapshot still contains any older unresolved deadlines.
      persistAccountSnapshot(snapshot);
      if (rejection) throw rejection;
    }
  });
}

export function confirmGuestFavorites(
  userId: string,
  confirmed: Set<string>,
  isCurrent: () => boolean,
) {
  return withFavoritesLock((locked) => {
    if (!isCurrent() || confirmed.size === 0) return;
    const latest = readPersistedFavorites();
    const mergeOwners = { ...latest.mergeOwners };
    const productIds = latest.productIds.filter((id) => {
      if (mergeOwners[id] !== userId || !confirmed.has(id.toLowerCase()))
        return true;
      delete mergeOwners[id];
      return false;
    });
    if (productIds.length !== latest.productIds.length) {
      if (!locked)
        throw new Error('Guest favorites cannot be reconciled across tabs');
      persistAccountSnapshot({ ...latest, productIds, mergeOwners });
    }
  });
}

export function removeAccountFavorite(
  userId: string,
  productId: string,
  isCurrent: () => boolean,
  remove: (deadline?: number) => Promise<void>,
) {
  return withFavoritesLock(async (locked) => {
    if (!isCurrent()) return;
    const latest = readPersistedFavorites();
    const mergeOwners = { ...latest.mergeOwners };
    const canonical = productId.toLowerCase();
    const productIds = latest.productIds.filter((id) => {
      if (
        id.toLowerCase() !== canonical ||
        (mergeOwners[id] && mergeOwners[id] !== userId)
      ) {
        return true;
      }
      delete mergeOwners[id];
      return false;
    });
    const key = deadlineKey(userId, canonical);
    const deadline = latest.mergeDeadlines?.[key];
    if (
      deadline !== undefined ||
      productIds.length !== latest.productIds.length
    ) {
      if (!locked)
        throw new Error('Guest favorites cannot be reconciled across tabs');
      if (productIds.length !== latest.productIds.length) {
        // Persist the explicit removal before DELETE, so reload cannot merge it.
        persistAccountSnapshot({ ...latest, productIds, mergeOwners });
      }
    }
    await remove(deadline);
    if (deadline !== undefined) {
      const mergeDeadlines = { ...latest.mergeDeadlines };
      delete mergeDeadlines[key];
      // The guest ID is already durably gone. A failed cleanup remains safe.
      try {
        persistAccountSnapshot({ productIds, mergeOwners, mergeDeadlines });
      } catch {
        // The stale deadline can only make a future deletion wait again.
      }
    }
  });
}

function syncFromStorage(event?: StorageEvent) {
  if (storageWriteFailed) return;
  if (event) {
    if (event.key !== FAVORITES_STORAGE_KEY && event.key !== null) return;
    try {
      if (event.storageArea !== window.localStorage) return;
    } catch {
      return;
    }
  }
  const latest = readSnapshot(FAVORITES_STORAGE_KEY);
  const current = useFavoritesStore.getState();
  if (
    latest &&
    (latest.productIds.length !== current.productIds.length ||
      latest.productIds.some(
        (id, index) =>
          id !== current.productIds[index] ||
          latest.mergeOwners?.[id] !== current.mergeOwners?.[id],
      ))
  ) {
    // Keep the existing hydration state and never echo a storage event.
    publishSnapshot(latest);
  }
}

let storageSubscribers = 0;

function subscribeToHydration(callback: () => void) {
  const unsubscribeStart = useFavoritesStore.persist.onHydrate(callback);
  const unsubscribeFinish =
    useFavoritesStore.persist.onFinishHydration(callback);
  if (++storageSubscribers === 1) {
    window.addEventListener('storage', syncFromStorage);
    syncFromStorage();
  }
  return () => {
    unsubscribeStart();
    unsubscribeFinish();
    if (--storageSubscribers === 0) {
      window.removeEventListener('storage', syncFromStorage);
    }
  };
}

export function useGuestFavoritesStatus() {
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    useFavoritesStore.persist.hasHydrated,
    () => false,
  );
  const initialized = useAuthStore((state) => state.isInitialized);
  const loading = useAuthStore((state) => state.isLoading);
  const signedIn = useAuthStore((state) => state.user !== null);

  if (!hydrated || !initialized || loading) return 'loading';
  return signedIn ? 'accountUnavailable' : 'guest';
}

export function canUseGuestFavorites() {
  const { isInitialized, isLoading, user } = useAuthStore.getState();
  return (
    useFavoritesStore.persist.hasHydrated() &&
    isInitialized &&
    !isLoading &&
    !user
  );
}
