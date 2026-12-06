'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getPublicContacts,
  type StoreContactsResponse,
} from '@/lib/contactsApi';

interface StoreContactsContextValue {
  data: StoreContactsResponse;
  isLoading: boolean;
  hasError: boolean;
  refetch: () => void;
}

const emptyContacts: StoreContactsResponse = {
  contacts: [],
  socialLinks: [],
};

const StoreContactsContext = createContext<StoreContactsContextValue | null>(
  null,
);

export function StoreContactsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState(emptyContacts);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isActive = true;

    getPublicContacts()
      .then((contacts) => {
        if (isActive) {
          setData(contacts);
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to load store contacts:', error);

        if (isActive) {
          setHasError(true);
        }
      })
      .finally(() => {
        if (isActive) {
          setIsLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [reloadKey]);

  const refetch = useCallback(() => {
    setIsLoading(true);
    setHasError(false);
    setReloadKey((current) => current + 1);
  }, []);

  const contextValue = useMemo(
    () => ({ data, isLoading, hasError, refetch }),
    [data, isLoading, hasError, refetch],
  );

  return (
    <StoreContactsContext.Provider value={contextValue}>
      {children}
    </StoreContactsContext.Provider>
  );
}

export function useStoreContacts(): StoreContactsContextValue {
  const context = useContext(StoreContactsContext);

  if (!context) {
    throw new Error(
      'useStoreContacts must be used inside StoreContactsProvider',
    );
  }

  return context;
}
