'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  STOREFRONT_THEME_STORAGE_KEY,
  type StorefrontTheme,
} from '@/lib/storefrontTheme';

interface StorefrontThemeContextValue {
  theme: StorefrontTheme;
  toggleTheme: () => void;
}

const StorefrontThemeContext =
  createContext<StorefrontThemeContextValue | null>(null);

function readSavedTheme(): StorefrontTheme | null {
  try {
    const value = localStorage.getItem(STOREFRONT_THEME_STORAGE_KEY);

    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function getSystemTheme(): StorefrontTheme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function applyTheme(theme: StorefrontTheme) {
  document.documentElement.dataset.storefrontTheme = theme;
}

export function StorefrontThemeProvider({
                                          children,
                                        }: {
  children: ReactNode;
}) {
  const [theme, setThemeState] = useState<StorefrontTheme>('light');

  useEffect(() => {
    const syncFromPreference = () => {
      const nextTheme = readSavedTheme() ?? getSystemTheme();

      applyTheme(nextTheme);
      setThemeState(nextTheme);
    };

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const handleSystemChange = () => {
      if (!readSavedTheme()) {
        syncFromPreference();
      }
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (
        event.key === STOREFRONT_THEME_STORAGE_KEY ||
        event.key === null
      ) {
        syncFromPreference();
      }
    };

    syncFromPreference();

    mediaQuery.addEventListener('change', handleSystemChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      mediaQuery.removeEventListener('change', handleSystemChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';

    try {
      localStorage.setItem(STOREFRONT_THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Если хранилище недоступно, выбор действует до закрытия вкладки
    }

    applyTheme(nextTheme);
    setThemeState(nextTheme);
  }, [theme]);

  return (
    <StorefrontThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </StorefrontThemeContext.Provider>
  );
}

export function useStorefrontTheme() {
  const context = useContext(StorefrontThemeContext);

  if (!context) {
    throw new Error(
      'useStorefrontTheme must be used inside StorefrontThemeProvider',
    );
  }

  return context;
}