'use client';

import { useSyncExternalStore } from 'react';
import { useCartStore } from './useCartStore';

export const useCartHydrated = () => {
  return useSyncExternalStore(
    (callback) => useCartStore.persist.onFinishHydration(callback),
    () => useCartStore.persist.hasHydrated(),
    () => false,
  );
};
