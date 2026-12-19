import { useSyncExternalStore } from 'react';
import { persist, createJSONStorage } from 'zustand/middleware';
import { create, type StoreApi } from 'zustand';
import { CanceledError } from 'axios';
import type { Product } from '@/types/product';
import {
  cartApi,
  sessionCartApi,
  isUncertainCartError,
  CartRequestError,
  type ServerCartItem,
  type AddCartResult,
} from '@/lib/cartApi';
import { getAuthSession } from '@/lib/authSession';
import {
  initializeCartRecovery,
  newCartDraftKey,
  readCartRecovery,
  removeCartRecovery,
  saveCartRecovery,
  withCartAccountLock,
  withGuestCartLock,
} from '@/lib/cartRecovery';
import {
  selectWishlistSession,
  useAuthStore,
  type WishlistSession,
} from './useAuthStore';

export interface CartEntry {
  productId: string;
  quantity: number;
}
export interface CartItem extends Product {
  quantity: number;
}

type CartCommand =
  | { kind: 'add' | 'update'; productId: string; quantity: number }
  | { kind: 'remove'; productId: string }
  | { kind: 'clear' };
type PendingMutation = {
  key: string;
  command: CartCommand;
  createdAt?: number;
  supersedes?: string;
};
type PendingMerge = { key: string; items: CartEntry[]; supersedes?: string };
type MutationResult = ServerCartItem | AddCartResult | { success: boolean };

interface CartStore {
  mode: 'guest' | 'authed';
  items: CartEntry[];
  products: Record<string, Product>;
  status: 'idle' | 'loading' | 'ready' | 'error';
  isMergeCompleted: boolean;
  isMergePending: boolean;
  mergeError: string | null;
  expiredMergeKey: string | null;
  pendingGuestItems: CartEntry[];
  pendingGuestByAccount: Record<string, PendingMerge[]>;
  pendingMutations: Record<string, PendingMutation>;
  accountSession: WishlistSession | null;
  favoriteAddPending: boolean;
  cartOperationPending: boolean;
  hydrationError: boolean;
  legacyRecoveryPending: boolean;
  restoreLegacyCart: (session: WishlistSession) => Promise<void>;
  retryMerge: () => Promise<void>;
  retryExpiredMerge: () => Promise<void>;
  setMode: (
    mode: 'guest' | 'authed',
    session?: WishlistSession | null,
  ) => Promise<void>;
  addAccountFavorite: (
    product: Product,
    session: WishlistSession,
    signal: AbortSignal,
    retryKey?: string,
  ) => Promise<{ added: boolean; stock?: number }>;
  addToCart: (product: Product, quantity?: number) => Promise<number | void>;
  updateQuantity: (productId: string, quantity: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: () => Promise<void>;
  getTotalCount: () => number;
  getTotalPrice: () => number;
}

const MAX_CART_QUANTITY = 99_999_999;
const GUEST_CART_KEY = 'furniture_guest_cart_v4';
const LEGACY_GUEST_CART_KEY = 'furniture_cart';

function getStock(product: Product) {
  return Math.min(MAX_CART_QUANTITY, Math.max(0, product.stock));
}

function readSavedItems(savedState: unknown): CartEntry[] {
  if (!savedState || typeof savedState !== 'object') return [];
  const savedItems = (savedState as { items?: unknown }).items;
  if (!Array.isArray(savedItems)) return [];
  const quantities = new Map<string, number>();
  for (const value of savedItems) {
    if (!value || typeof value !== 'object') continue;
    const item = value as Record<string, unknown>;
    const productId = item.productId ?? item.id;
    const quantity = item.quantity;
    if (
      typeof productId !== 'string' ||
      productId.length === 0 ||
      typeof quantity !== 'number' ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    )
      continue;
    quantities.set(
      productId,
      Math.min(MAX_CART_QUANTITY, (quantities.get(productId) ?? 0) + quantity),
    );
  }
  return Array.from(quantities, ([productId, quantity]) => ({
    productId,
    quantity,
  }));
}

function parseServerCart(items: ServerCartItem[]) {
  const products: Record<string, Product> = {};
  const entries = items
    .filter((item) => item.quantity > 0)
    .map((item) => {
      products[item.productId] = item.product;
      return { productId: item.productId, quantity: item.quantity };
    });
  return { items: entries, products };
}

function applyServerCart(
  items: ServerCartItem[],
  set: StoreApi<CartStore>['setState'],
) {
  set({ ...parseServerCart(items), status: 'ready' });
}

function readPendingMerges(value: unknown): Record<string, PendingMerge[]> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([id, batches]) => {
      if (!Array.isArray(batches)) return [];
      const valid = batches.flatMap((batch) => {
        if (!batch || typeof batch.key !== 'string') return [];
        const items = readSavedItems({ items: batch.items });
        return items.length ? [{ key: batch.key, items }] : [];
      });
      return valid.length ? [[id, valid]] : [];
    }),
  );
}

function readPendingMutations(value: unknown): Record<string, PendingMutation> {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => {
      if (!entry || typeof entry.key !== 'string' || !entry.command)
        return false;
      const command = entry.command;
      return (
        command.kind === 'clear' ||
        (typeof command.productId === 'string' &&
          (command.kind === 'remove' ||
            ((command.kind === 'add' || command.kind === 'update') &&
              Number.isSafeInteger(command.quantity) &&
              command.quantity > 0)))
      );
    }),
  );
}

type GuestSnapshot = {
  items?: CartEntry[];
  pendingGuestByAccount?: Record<string, PendingMerge[]>;
  pendingMutations?: Record<string, PendingMutation>;
  claims?: Record<string, PendingMerge[]>;
  legacyItems?: CartEntry[];
};

function readGuestSnapshot(): GuestSnapshot {
  const raw = localStorage.getItem(GUEST_CART_KEY);
  if (raw) return JSON.parse(raw).state ?? {};
  const legacy = localStorage.getItem(LEGACY_GUEST_CART_KEY);
  const original = legacy ? (JSON.parse(legacy).state ?? {}) : {};
  // v2 stored both ordinary guest items and failed account merges in items,
  // without an owner. Preserve them separately until a customer confirms
  // recovery into an authenticated account. Account-tagged journals remain recoverable.
  const snapshot: GuestSnapshot = {
    ...original,
    items: [],
    legacyItems: original.items ?? [],
  };
  writeGuestSnapshot(snapshot);
  if (legacy)
    localStorage.setItem(
      LEGACY_GUEST_CART_KEY,
      JSON.stringify({ state: { items: [] }, version: 2 }),
    );
  return snapshot;
}

function hasLegacyRecovery(snapshot: GuestSnapshot | null | undefined) {
  return readSavedItems({ items: snapshot?.legacyItems }).length > 0;
}

function writeGuestSnapshot(snapshot: GuestSnapshot) {
  localStorage.setItem(
    GUEST_CART_KEY,
    JSON.stringify({ state: snapshot, version: 4 }),
  );
}

let cartModeRevision = 0;
let cartTail: Promise<void> | undefined;
let guestRefreshOwner: AbortSignal | undefined;

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => {
      function resetQueue() {
        cartModeRevision += 1;
        cartTail = undefined;
      }

      function currentSession(session: WishlistSession) {
        const revision = cartModeRevision;
        const owner = getAuthSession();
        return () =>
          revision === cartModeRevision &&
          owner === getAuthSession() &&
          get().mode === 'authed' &&
          get().accountSession === session &&
          selectWishlistSession(useAuthStore.getState()) === session;
      }

      function syncRecovery(accountId: string) {
        const state = get();
        initializeCartRecovery(
          accountId,
          state.pendingGuestByAccount[accountId] ?? [],
          state.pendingMutations[accountId],
        );
        const storedBatches = readCartRecovery<PendingMerge>(
          accountId,
          'merge',
        );
        const supersededKeys = new Set(
          storedBatches.flatMap((batch) =>
            batch.supersedes ? [batch.supersedes] : [],
          ),
        );
        const batches = storedBatches.filter(
          (batch) => !supersededKeys.has(batch.key),
        );
        for (const key of supersededKeys)
          removeCartRecovery(accountId, 'merge', key);
        const storedMutations = readCartRecovery<PendingMutation>(
          accountId,
          'mutation',
        );
        const supersededMutations = new Set(
          storedMutations.flatMap((entry) =>
            entry.supersedes ? [entry.supersedes] : [],
          ),
        );
        const mutations = storedMutations
          .filter((entry) => !supersededMutations.has(entry.key))
          .sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
        for (const key of supersededMutations)
          removeCartRecovery(accountId, 'mutation', key);
        const pending = { ...state.pendingMutations };
        if (mutations[0]) pending[accountId] = mutations[0];
        else delete pending[accountId];
        set({
          pendingGuestByAccount: {
            ...state.pendingGuestByAccount,
            [accountId]: batches,
          },
          pendingMutations: pending,
          ...(state.accountSession?.user.id === accountId
            ? { pendingGuestItems: batches.flatMap((batch) => batch.items) }
            : {}),
        });
      }

      function enqueue<T>(
        session: WishlistSession,
        work: (current: () => boolean) => Promise<T>,
      ): Promise<T> {
        const current = currentSession(session);
        const run = () =>
          withCartAccountLock(session.user.id, async () => {
            if (!current()) throw new CanceledError('Cart session changed');
            syncRecovery(session.user.id);
            if (!current()) throw new CanceledError('Cart session changed');
            return work(current);
          });
        const promise = cartTail
          ? cartTail.then(run)
          : Promise.resolve().then(run);
        const tail = promise.then(
          () => undefined,
          () => undefined,
        );
        cartTail = tail;
        set({ cartOperationPending: true });
        void tail.then(() => {
          if (cartTail === tail) {
            cartTail = undefined;
            if (current()) set({ cartOperationPending: false });
          }
        });
        return promise;
      }

      async function reconcile(
        session: WishlistSession,
        current: () => boolean,
      ) {
        if (!current()) return;
        try {
          const data = await sessionCartApi(session).get();
          if (current()) applyServerCart(data.items, set);
        } catch {
          if (current()) set({ status: 'error' });
        }
      }

      function forgetMutation(accountId: string, key: string) {
        removeCartRecovery(accountId, 'mutation', key);
        syncRecovery(accountId);
      }

      function clockReplacement(error: unknown) {
        if (
          error instanceof CartRequestError &&
          error.status === 400 &&
          error.code === 'CART_KEY_CLOCK_REJECTED' &&
          /^v2:\d{13}:[0-9a-f-]{36}$/i.test(error.replacementKey ?? '')
        )
          return error.replacementKey;
        return undefined;
      }

      // A short shared-storage lock also covers browsers using IndexedDB.
      // Persist the replacement before deleting the old record; supersedes
      // makes the transition safe if a tab closes between writes.
      async function replaceRecovery<T extends PendingMerge | PendingMutation>(
        session: WishlistSession,
        kind: 'merge' | 'mutation',
        old: T,
        key: string,
        current: () => boolean,
      ): Promise<T | undefined> {
        return withGuestCartLock(() => {
          if (!current()) throw new CanceledError('Cart session changed');
          const records = readCartRecovery<T>(session.user.id, kind);
          const replacement = records.find(
            (record) => record.supersedes === old.key,
          );
          if (replacement) {
            syncRecovery(session.user.id);
            return replacement;
          }
          if (!records.some((record) => record.key === old.key)) {
            syncRecovery(session.user.id);
            return undefined;
          }
          const next = { ...old, key, supersedes: old.key };
          saveCartRecovery(session.user.id, kind, next);
          removeCartRecovery(session.user.id, kind, old.key);
          syncRecovery(session.user.id);
          return next;
        });
      }

      async function sendMutation(
        session: WishlistSession,
        pending: PendingMutation,
        current: () => boolean,
        allowReplacement = true,
      ): Promise<MutationResult> {
        const api = sessionCartApi(session);
        const { command, key } = pending;
        async function send() {
          if (!current()) throw new CanceledError('Cart session changed');
          switch (command.kind) {
            case 'add':
              return api.add(command.productId, command.quantity, key);
            case 'update':
              return api.update(command.productId, command.quantity, key);
            case 'remove':
              return api.remove(command.productId, key);
            case 'clear':
              return api.clear(key);
          }
        }
        try {
          let result: MutationResult;
          try {
            result = await send();
          } catch (error) {
            // The request may have committed. Retry the exact receipt key once.
            if (
              !current() ||
              !isUncertainCartError(error) ||
              (error instanceof CartRequestError &&
                (error.status === 401 || error.status === 403))
            )
              throw error;
            result = await send();
          }
          if (!current()) throw new CanceledError('Cart session changed');
          if (
            command.kind === 'add' &&
            (!('addedQuantity' in result) ||
              typeof result.addedQuantity !== 'number' ||
              !Number.isSafeInteger(result.addedQuantity) ||
              result.addedQuantity < 0 ||
              result.addedQuantity > command.quantity ||
              !('productId' in result) ||
              result.productId !== command.productId ||
              !('product' in result) ||
              !result.product)
          ) {
            throw new Error('Invalid cart addition receipt');
          }
          forgetMutation(session.user.id, key);
          return result;
        } catch (error) {
          const replacementKey = clockReplacement(error);
          if (current() && replacementKey) {
            if (!allowReplacement)
              throw new Error('Cart clock recovery requires retry');
            const replacement = await replaceRecovery(
              session,
              'mutation',
              pending,
              replacementKey,
              current,
            );
            if (replacement)
              return sendMutation(session, replacement, current, false);
            // Another tab already settled the replacement. Only read its receipt.
            return api.receipt(replacementKey);
          }
          if (current() && !isUncertainCartError(error))
            forgetMutation(session.user.id, key);
          throw error;
        }
      }

      async function recoverPrevious(
        session: WishlistSession,
        current: () => boolean,
      ) {
        let pending = get().pendingMutations[session.user.id];
        while (pending) {
          try {
            await sendMutation(session, pending, current);
          } catch (error) {
            if (!current() || isUncertainCartError(error)) throw error;
          }
          pending = get().pendingMutations[session.user.id];
        }
      }

      function identical(
        pending: PendingMutation | undefined,
        command: CartCommand,
      ) {
        return (
          pending && JSON.stringify(pending.command) === JSON.stringify(command)
        );
      }

      async function perform(
        session: WishlistSession,
        command: CartCommand,
        current: () => boolean,
        optimistic?: () => void,
      ) {
        let pending: PendingMutation | undefined =
          get().pendingMutations[session.user.id];
        if (pending && !identical(pending, command)) {
          await recoverPrevious(session, current);
          await reconcile(session, current);
          pending = undefined;
        }
        if (!current()) throw new CanceledError('Cart session changed');
        if (!pending) {
          pending = {
            key: await sessionCartApi(session).issueKey(),
            command,
            createdAt: Date.now(),
          };
          if (!current()) throw new CanceledError('Cart session changed');
          saveCartRecovery(session.user.id, 'mutation', pending);
          // Persist the identity before dispatch so reloads cannot duplicate it.
          set({
            pendingMutations: {
              ...get().pendingMutations,
              [session.user.id]: pending,
            },
          });
          if (!current()) throw new CanceledError('Cart session changed');
          optimistic?.();
        }
        try {
          const result = await sendMutation(session, pending, current);
          // A saved receipt describes the original mutation, not today's cart.
          await reconcile(session, current);
          if (!current()) throw new CanceledError('Cart session changed');
          return result;
        } catch (error) {
          await reconcile(session, current);
          if (current() && get().pendingMutations[session.user.id])
            set({ status: 'error' });
          throw error;
        }
      }

      // All guest changes read and write the shared snapshot under the claim lock.
      // The account store never persists its view of guest items.
      async function guestOperation<T>(
        work: () => T,
        persistItems = true,
        owner = getAuthSession(),
      ): Promise<T | undefined> {
        return withGuestCartLock(() => {
          if (
            owner !== getAuthSession() ||
            get().mode !== 'guest' ||
            useAuthStore.getState().user ||
            useAuthStore.getState().isLoading
          )
            return;
          const snapshot = readGuestSnapshot();
          set({
            items: readSavedItems(snapshot),
            legacyRecoveryPending: hasLegacyRecovery(snapshot),
          });
          const result = work();
          if (persistItems)
            writeGuestSnapshot({ ...snapshot, items: get().items });
          return result;
        });
      }

      function setQuantity(
        productId: string,
        quantity: number,
        product?: Product,
      ) {
        set((state) => ({
          items: [
            ...state.items.filter((item) => item.productId !== productId),
            ...(quantity > 0 ? [{ productId, quantity }] : []),
          ],
          ...(product
            ? { products: { ...state.products, [productId]: product } }
            : {}),
        }));
      }

      function quantityOf(productId: string) {
        return (
          get().items.find((item) => item.productId === productId)?.quantity ??
          0
        );
      }

      function readySession() {
        const state = get();
        const session = state.accountSession;
        return state.mode === 'authed' &&
          state.isMergeCompleted &&
          session &&
          selectWishlistSession(useAuthStore.getState()) === session
          ? session
          : null;
      }

      return {
        mode: 'guest',
        items: [],
        products: {},
        status: 'idle',
        isMergeCompleted: false,
        isMergePending: false,
        mergeError: null,
        expiredMergeKey: null,
        pendingGuestItems: [],
        pendingGuestByAccount: {},
        pendingMutations: {},
        accountSession: null,
        favoriteAddPending: false,
        cartOperationPending: false,
        hydrationError: false,
        legacyRecoveryPending: false,

        restoreLegacyCart: async (session) => {
          if (
            !useCartStore.persist.hasHydrated() ||
            readySession() !== session ||
            get().isMergePending ||
            get().cartOperationPending
          )
            return;
          const current = currentSession(session);
          set({ isMergePending: true });
          try {
            const claimed = await withGuestCartLock(() => {
              if (!current() || get().cartOperationPending) return false;
              const snapshot = readGuestSnapshot();
              const recovered = readSavedItems({ items: snapshot.legacyItems });
              if (!recovered.length) {
                set({ legacyRecoveryPending: false });
                return false;
              }
              const accountId = session.user.id;
              const claims = { ...snapshot.claims };
              const batches = [...(claims[accountId] ?? [])];
              for (let offset = 0; offset < recovered.length; offset += 50) {
                batches.push({
                  key: newCartDraftKey(),
                  items: recovered.slice(offset, offset + 50),
                });
              }
              claims[accountId] = batches;
              // Transfer ownership in a single durable write. The existing
              // account initialization imports these claims before dispatch.
              writeGuestSnapshot({ ...snapshot, claims, legacyItems: [] });
              set({
                legacyRecoveryPending: false,
                isMergePending: false,
                isMergeCompleted: false,
                status: 'loading',
              });
              return true;
            });
            if (claimed && current()) await get().setMode('authed', session);
          } catch {
            if (current()) set({ status: 'error' });
          } finally {
            if (current()) set({ isMergePending: false });
          }
        },

        setMode: async (
          mode,
          session = selectWishlistSession(useAuthStore.getState()),
        ) => {
          const state = get();
          if (mode === 'guest') {
            if (state.mode === 'guest') return;
            resetQueue();
            set({
              mode: 'guest',
              items: [],
              products: {},
              status: 'idle',
              isMergeCompleted: false,
              isMergePending: false,
              mergeError: null,
              expiredMergeKey: null,
              pendingGuestItems: [],
              accountSession: null,
              favoriteAddPending: false,
              cartOperationPending: false,
            });
            await guestOperation(() => undefined, false);
            return;
          }
          if (
            !session ||
            selectWishlistSession(useAuthStore.getState()) !== session
          )
            return;
          const accountId = session.user.id;
          const owner = getAuthSession();
          let prepared = false;
          try {
            // The guest snapshot is claimed while holding a browser-wide lock.
            // A second tab can have an obsolete guest snapshot in memory.
            await withGuestCartLock(() => {
              if (
                owner !== getAuthSession() ||
                selectWishlistSession(useAuthStore.getState()) !== session
              )
                return;
              const latest = get();
              if (
                latest.accountSession === session &&
                (latest.isMergePending || latest.isMergeCompleted)
              )
                return;
              resetQueue();
              const snapshot = readGuestSnapshot();
              const guest =
                latest.mode === 'guest' ? readSavedItems(snapshot) : [];
              initializeCartRecovery(
                accountId,
                readPendingMerges(snapshot.pendingGuestByAccount)[accountId] ??
                  [],
                readPendingMutations(snapshot.pendingMutations)[accountId],
              );
              const claims = { ...snapshot.claims };
              const claimed = [...(claims[accountId] ?? [])];
              for (let offset = 0; offset < guest.length; offset += 50) {
                claimed.push({
                  key: newCartDraftKey(),
                  items: guest.slice(offset, offset + 50),
                });
              }
              // One atomic localStorage write transfers ownership before any request.
              // A crash before journal import leaves the claim assigned to this account.
              if (claimed.length) {
                claims[accountId] = claimed;
                writeGuestSnapshot({
                  ...snapshot,
                  items:
                    latest.mode === 'guest' ? [] : readSavedItems(snapshot),
                  claims,
                });
                for (const batch of claimed)
                  saveCartRecovery(accountId, 'merge', batch);
                delete claims[accountId];
                writeGuestSnapshot({ ...readGuestSnapshot(), claims });
              }
              syncRecovery(accountId);
              const batches = get().pendingGuestByAccount[accountId] ?? [];
              set({
                mode: 'authed',
                items: [],
                products: {},
                status: 'loading',
                isMergePending: true,
                isMergeCompleted: false,
                mergeError: null,
                expiredMergeKey: null,
                accountSession: session,
                legacyRecoveryPending: hasLegacyRecovery(snapshot),
                favoriteAddPending: false,
                cartOperationPending: false,
                pendingGuestItems: batches.flatMap((batch) => batch.items),
                pendingGuestByAccount: {
                  ...get().pendingGuestByAccount,
                  [accountId]: batches,
                },
              });
              prepared = true;
            });
          } catch (error) {
            if (
              owner === getAuthSession() &&
              selectWishlistSession(useAuthStore.getState()) === session
            ) {
              // Keep unclaimed guest items intact when durable browser storage fails.
              set({
                status: 'error',
                cartOperationPending: false,
                ...(get().mode === 'authed' && !get().isMergeCompleted
                  ? {
                      mergeError: 'Cart synchronization failed',
                      isMergePending: false,
                    }
                  : {}),
              });
              console.error('Cart recovery storage unavailable', error);
            }
            return;
          }
          if (!prepared) return;
          const current = currentSession(session);
          const api = sessionCartApi(session);
          try {
            await withCartAccountLock(accountId, async () => {
              if (!current()) return;
              syncRecovery(accountId);
              await recoverPrevious(session, current);
              for (const saved of get().pendingGuestByAccount[accountId] ??
                []) {
                if (!current()) return;
                let batch: PendingMerge | undefined = saved;
                if (batch.key.startsWith('draft:')) {
                  batch = await replaceRecovery(
                    session,
                    'merge',
                    batch,
                    await api.issueKey(),
                    current,
                  );
                  if (!batch) continue;
                }
                try {
                  await api.merge(batch.items, batch.key);
                } catch (error) {
                  const replacementKey = clockReplacement(error);
                  if (current() && replacementKey) {
                    batch = await replaceRecovery(
                      session,
                      'merge',
                      batch,
                      replacementKey,
                      current,
                    );
                    if (!batch) continue;
                    try {
                      await api.merge(batch.items, batch.key);
                    } catch (retryError) {
                      if (
                        current() &&
                        retryError instanceof CartRequestError &&
                        retryError.status === 410
                      )
                        set({ expiredMergeKey: batch.key });
                      throw retryError;
                    }
                  } else {
                    if (
                      current() &&
                      error instanceof CartRequestError &&
                      error.status === 410
                    )
                      set({ expiredMergeKey: batch.key });
                    throw error;
                  }
                }
                if (!current()) return;
                removeCartRecovery(accountId, 'merge', batch.key);
                syncRecovery(accountId);
              }
              const data = await api.get();
              if (!current()) return;
              set({
                ...parseServerCart(data.items),
                status: 'ready',
                isMergeCompleted: true,
                isMergePending: false,
                mergeError: null,
              });
            });
          } catch (error) {
            if (!current()) return;
            set({
              status: 'error',
              isMergePending: false,
              isMergeCompleted: false,
              mergeError: 'Cart synchronization failed',
            });
            console.error('Cart synchronization failed', error);
          }
        },

        retryMerge: async () => {
          const state = get();
          if (
            state.mode === 'authed' &&
            !state.isMergeCompleted &&
            !state.isMergePending &&
            state.accountSession
          ) {
            await get().setMode('authed', state.accountSession);
          }
        },

        retryExpiredMerge: async () => {
          const {
            accountSession: session,
            expiredMergeKey,
            isMergePending,
          } = get();
          if (!session || !expiredMergeKey || isMergePending) return;
          const current = currentSession(session);
          set({ isMergePending: true });
          try {
            await withCartAccountLock(session.user.id, async () => {
              if (!current()) return;
              syncRecovery(session.user.id);
              const old = get().pendingGuestByAccount[session.user.id]?.find(
                (batch) => batch.key === expiredMergeKey,
              );
              if (!old) return;
              // Explicit customer confirmation creates a new merge. Persist the
              // replacement before removing the expired operation so a reload
              // cannot lose the saved products.
              saveCartRecovery(session.user.id, 'merge', {
                key: newCartDraftKey(),
                items: old.items,
                supersedes: old.key,
              });
              removeCartRecovery(session.user.id, 'merge', old.key);
              syncRecovery(session.user.id);
            });
          } catch (error) {
            console.error('Expired cart recovery failed', error);
            return;
          } finally {
            if (current()) set({ isMergePending: false });
          }
          if (current()) await get().retryMerge();
        },

        addAccountFavorite: async (product, session, signal, retryKey) => {
          if (
            !useCartStore.persist.hasHydrated() ||
            readySession() !== session ||
            signal.aborted ||
            get().favoriteAddPending
          )
            return { added: false };
          const current = currentSession(session);
          set({ favoriteAddPending: true });
          try {
            return await enqueue(session, async (active) => {
              if (signal.aborted) return { added: false };
              const command: CartCommand = {
                kind: 'add',
                productId: product.id,
                quantity: 1,
              };
              const pending = get().pendingMutations[session.user.id];
              if (
                retryKey &&
                (pending?.key !== retryKey || !identical(pending, command))
              ) {
                // Another tab may already have settled this key. Ask for the
                // original result without dispatching a fresh operation.
                const api = sessionCartApi(session);
                let result: AddCartResult;
                try {
                  result = await api.receipt(retryKey);
                } catch (error) {
                  const replacementKey = clockReplacement(error);
                  if (!replacementKey || !active()) throw error;
                  result = await api.receipt(replacementKey);
                }
                if (
                  result.productId !== product.id ||
                  !Number.isSafeInteger(result.addedQuantity) ||
                  result.addedQuantity < 0 ||
                  result.addedQuantity > 1 ||
                  !result.product
                )
                  throw new Error('Invalid cart addition receipt');
                await reconcile(session, active);
                if (!active() || signal.aborted) return { added: false };
                return {
                  added: result.addedQuantity > 0,
                  stock: result.product.stock,
                };
              }
              if (!identical(pending, command)) {
                await recoverPrevious(session, active);
                const cart = await sessionCartApi(session).get();
                if (!active() || signal.aborted) return { added: false };
                applyServerCart(cart.items, set);
                if (quantityOf(product.id) >= getStock(product))
                  return { added: false, stock: product.stock };
              }
              const result = await perform(session, command, active, () =>
                setQuantity(product.id, quantityOf(product.id) + 1, product),
              );
              if (!('addedQuantity' in result))
                throw new Error('Invalid cart addition receipt');
              return {
                added: result.addedQuantity > 0,
                stock: result.product.stock,
              };
            });
          } finally {
            if (current()) set({ favoriteAddPending: false });
          }
        },

        addToCart: async (product, quantity = 1) => {
          if (
            !Number.isSafeInteger(quantity) ||
            quantity <= 0 ||
            quantity > MAX_CART_QUANTITY
          )
            return 0;
          if (get().mode === 'guest') {
            if (
              useAuthStore.getState().isLoading ||
              useAuthStore.getState().user
            )
              throw new Error('Cart session is not ready');
            // Authentication transitions must not accidentally turn an account click into a guest add.
            return (
              (await guestOperation(() => {
                const before = quantityOf(product.id);
                const next = Math.min(before + quantity, getStock(product));
                setQuantity(product.id, next, product);
                return Math.max(0, next - before);
              })) ?? 0
            );
          }
          const session = readySession();
          if (!session) throw new Error('Account cart is not ready');
          return enqueue(session, async (current) => {
            const result = await perform(
              session,
              { kind: 'add', productId: product.id, quantity },
              current,
              () => {
                setQuantity(
                  product.id,
                  Math.min(
                    quantityOf(product.id) + quantity,
                    getStock(product),
                  ),
                  product,
                );
              },
            );
            if (!('addedQuantity' in result))
              throw new Error('Invalid cart addition receipt');
            return result.addedQuantity;
          });
        },

        updateQuantity: async (productId, quantity) => {
          if (!Number.isSafeInteger(quantity) || quantity > MAX_CART_QUANTITY)
            return;
          if (quantity <= 0) return get().removeFromCart(productId);
          if (get().mode === 'guest') {
            await guestOperation(() => {
              const product = get().products[productId];
              if (product && quantityOf(productId) > 0)
                setQuantity(productId, Math.min(quantity, getStock(product)));
            });
            return;
          }
          const session = readySession();
          if (!session) return;
          try {
            await enqueue(session, (current) =>
              perform(
                session,
                { kind: 'update', productId, quantity },
                current,
                () => setQuantity(productId, quantity),
              ),
            );
          } catch {
            /* Cart state is reconciled, or marked unavailable for retry. */
          }
        },

        removeFromCart: async (productId) => {
          if (get().mode === 'guest') {
            await guestOperation(() => setQuantity(productId, 0));
            return;
          }
          const session = readySession();
          if (!session) return;
          try {
            await enqueue(session, (current) =>
              perform(session, { kind: 'remove', productId }, current, () =>
                setQuantity(productId, 0),
              ),
            );
          } catch {
            /* Cart state is reconciled, or marked unavailable for retry. */
          }
        },

        clearCart: async () => {
          if (get().mode === 'guest') {
            await guestOperation(() => set({ items: [], products: {} }));
            return;
          }
          const session = readySession();
          if (!session) return;
          try {
            await enqueue(session, (current) =>
              perform(session, { kind: 'clear' }, current, () =>
                set({ items: [], products: {} }),
              ),
            );
          } catch {
            /* The pending receipt remains recoverable through cart retry. */
          }
        },

        refreshCart: async () => {
          const state = get();
          const authenticated = selectWishlistSession(useAuthStore.getState());
          if (state.mode === 'guest' && authenticated) {
            await get().setMode('authed', authenticated);
            return;
          }
          if (state.mode === 'authed') {
            const session = readySession();
            if (!session) return;
            const active = currentSession(session);
            try {
              await enqueue(session, async (current) => {
                set({ status: 'loading' });
                await recoverPrevious(session, current);
                await reconcile(session, current);
              });
            } catch {
              if (active()) set({ status: 'error' });
            }
            return;
          }
          const auth = useAuthStore.getState();
          if (!auth.isInitialized || auth.isLoading || auth.user) return;
          const revision = cartModeRevision;
          const owner = getAuthSession();
          if (state.status === 'loading' && guestRefreshOwner === owner) return;
          const current = () =>
            revision === cartModeRevision &&
            owner === getAuthSession() &&
            get().mode === 'guest' &&
            !useAuthStore.getState().user &&
            !useAuthStore.getState().isLoading;
          guestRefreshOwner = owner;
          set({ status: 'loading' });
          try {
            while (current()) {
              const items = await guestOperation(
                () => get().items,
                false,
                owner,
              );
              if (!items || !current()) return;
              const results = await Promise.all(
                items.map(
                  async ({ productId }) =>
                    [productId, await cartApi.getProduct(productId)] as const,
                ),
              );
              if (!current()) return;
              const complete = await guestOperation(
                () => {
                  const currentState = get();
                  const products = { ...currentState.products };
                  for (const [productId, product] of results) {
                    if (product) products[productId] = product;
                    else delete products[productId];
                  }
                  const entries = currentState.items.flatMap((item) => {
                    if (!results.some(([id]) => id === item.productId))
                      return [item];
                    const product = products[item.productId];
                    const quantity = product
                      ? Math.min(item.quantity, getStock(product))
                      : 0;
                    return quantity > 0 ? [{ ...item, quantity }] : [];
                  });
                  const complete = entries.every(
                    (item) => !!products[item.productId],
                  );
                  set({
                    products,
                    items: entries,
                    status: complete ? 'ready' : 'loading',
                  });
                  return complete;
                },
                true,
                owner,
              );
              if (complete !== false) return;
            }
          } catch {
            if (current()) set({ status: 'error' });
          } finally {
            if (guestRefreshOwner === owner) {
              guestRefreshOwner = undefined;
              if (current() && get().status === 'loading')
                set({ status: 'idle' });
            }
          }
        },

        getTotalCount: () =>
          get().items.reduce((total, item) => total + item.quantity, 0),
        getTotalPrice: () => {
          const { items, products } = get();
          return items.reduce(
            (total, item) =>
              total +
              (Number(products[item.productId]?.price) || 0) * item.quantity,
            0,
          );
        },
      };
    },
    {
      name: GUEST_CART_KEY,
      version: 4,
      // Hydration reads the legacy snapshot. Only explicit locked guest actions
      // and claims write it; account state and stale UI snapshots never do.
      storage: createJSONStorage(() => ({
        getItem: () =>
          withGuestCartLock(() =>
            JSON.stringify({ state: readGuestSnapshot(), version: 4 }),
          ),
        setItem: () => undefined,
        removeItem: () => undefined,
      })),
      onRehydrateStorage: () => (_state, error) => {
        if (typeof window !== 'undefined')
          useCartStore.setState({ hydrationError: !!error });
      },
      partialize: (state) => ({
        items: state.mode === 'guest' ? state.items : [],
        pendingGuestByAccount: state.pendingGuestByAccount,
        pendingMutations: state.pendingMutations,
      }),
      migrate: (saved) => {
        const data = saved as {
          pendingGuestByAccount?: unknown;
          pendingMutations?: unknown;
        } | null;
        return {
          items: readSavedItems(saved),
          pendingGuestByAccount: readPendingMerges(data?.pendingGuestByAccount),
          pendingMutations: readPendingMutations(data?.pendingMutations),
        };
      },
      merge: (saved, state) => {
        if (state.mode === 'authed')
          return {
            ...state,
            legacyRecoveryPending: hasLegacyRecovery(saved as GuestSnapshot),
          };
        const data = saved as {
          pendingGuestByAccount?: unknown;
          pendingMutations?: unknown;
        } | null;
        return {
          ...state,
          legacyRecoveryPending: hasLegacyRecovery(saved as GuestSnapshot),
          items: readSavedItems(saved),
          pendingGuestByAccount: readPendingMerges(data?.pendingGuestByAccount),
          pendingMutations: readPendingMutations(data?.pendingMutations),
        };
      },
    },
  ),
);

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== GUEST_CART_KEY) return;
    void withGuestCartLock(() => {
      const snapshot = readGuestSnapshot();
      useCartStore.setState({
        legacyRecoveryPending: hasLegacyRecovery(snapshot),
      });
      if (
        useCartStore.getState().mode === 'guest' &&
        !useAuthStore.getState().user
      )
        useCartStore.setState({ items: readSavedItems(snapshot) });
    })
      .then(() => {
        const state = useCartStore.getState();
        if (
          state.mode === 'guest' &&
          state.items.some((item) => !state.products[item.productId])
        )
          void state.refreshCart();
      })
      .catch(() => undefined);
  });
}

function subscribeToHydration(callback: () => void) {
  const unsubscribeStart = useCartStore.persist.onHydrate(callback);
  const unsubscribeFinish = useCartStore.persist.onFinishHydration(callback);
  return () => {
    unsubscribeStart();
    unsubscribeFinish();
  };
}
function getHydrationSnapshot() {
  return useCartStore.persist.hasHydrated();
}
function getServerHydrationSnapshot() {
  return false;
}

export async function retryCartHydration() {
  useCartStore.setState({ hydrationError: false });
  await useCartStore.persist.rehydrate();
}

export function useCartHydrated() {
  return useSyncExternalStore(
    subscribeToHydration,
    getHydrationSnapshot,
    getServerHydrationSnapshot,
  );
}
