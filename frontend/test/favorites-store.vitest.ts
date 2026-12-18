import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store/useAuthStore';
import {
  FAVORITES_STORAGE_KEY,
  useFavoritesStore,
} from '@/store/useFavoritesStore';

beforeEach(() => {
  useAuthStore.setState({ user: null, isInitialized: true });
  useFavoritesStore.setState({ productIds: [] });
  localStorage.clear();
});

afterEach(() => vi.restoreAllMocks());

it('toggles and removes items and persists only product IDs in a versioned snapshot', () => {
  const { toggle, remove } = useFavoritesStore.getState();
  toggle('chair');
  toggle('table');
  toggle('chair');
  toggle('lamp');
  remove('lamp');
  remove('missing');
  expect(useFavoritesStore.getState().productIds).toEqual(['table']);
  expect(JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY)!)).toEqual({
    state: { productIds: ['table'] },
    version: 1,
  });
});

it('restores and deduplicates valid IDs from a persisted snapshot', async () => {
  localStorage.setItem(
    FAVORITES_STORAGE_KEY,
    JSON.stringify({
      version: 1,
      state: {
        productIds: [
          'chair',
          'table',
          'chair',
          5,
          null,
          {},
          '',
          ' ',
          '../chair',
          ' sofa',
        ],
      },
    }),
  );

  await useFavoritesStore.persist.rehydrate();

  expect(useFavoritesStore.persist.hasHydrated()).toBe(true);
  expect(useFavoritesStore.getState().productIds).toEqual(['chair', 'table']);
});

it.each(['{', 'null', '{"state":{"productIds":"chair"},"version":1}'])(
  'hydrates safely with malformed storage %s',
  async (payload) => {
    localStorage.setItem(FAVORITES_STORAGE_KEY, payload);
    await useFavoritesStore.persist.rehydrate();
    expect(useFavoritesStore.persist.hasHydrated()).toBe(true);
    expect(useFavoritesStore.getState().productIds).toEqual([]);
  },
);

it('keeps guest actions usable in memory when storage reads or writes throw', async () => {
  const blocked = () => {
    throw new DOMException('Storage blocked', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);

  await useFavoritesStore.persist.rehydrate();
  expect(useFavoritesStore.persist.hasHydrated()).toBe(true);
  useFavoritesStore.getState().toggle('chair');
  expect(useFavoritesStore.getState().productIds).toEqual(['chair']);
  useFavoritesStore.getState().remove('chair');
  expect(useFavoritesStore.getState().productIds).toEqual([]);
  expect(() => useFavoritesStore.persist.clearStorage()).not.toThrow();
});

it('does not replace in-memory edits with a stale snapshot when only writes fail', () => {
  const { toggle, remove } = useFavoritesStore.getState();
  toggle('oak');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage full', 'QuotaExceededError');
  });
  toggle('pine');
  remove('oak');
  expect(useFavoritesStore.getState().productIds).toEqual(['pine']);
  expect(
    JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY)!).state.productIds,
  ).toEqual(['oak']);
});

it('uses the persisted snapshot even if a storage event has not reached this tab', () => {
  useFavoritesStore.setState({ productIds: ['oak', 'pine'] });
  localStorage.setItem(
    FAVORITES_STORAGE_KEY,
    JSON.stringify({ state: { productIds: ['pine'] }, version: 1 }),
  );
  useFavoritesStore.getState().remove('pine');
  expect(useFavoritesStore.getState().productIds).toEqual([]);
  expect(
    JSON.parse(localStorage.getItem(FAVORITES_STORAGE_KEY)!).state.productIds,
  ).toEqual([]);
});
