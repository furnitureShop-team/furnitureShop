import { STOREFRONT_THEME_STORAGE_KEY } from './lib/storefrontTheme';

let savedTheme: string | null = null;

try {
  savedTheme = localStorage.getItem(STOREFRONT_THEME_STORAGE_KEY);
} catch {
  // Если хранилище недоступно, используется системная настройка
}

const theme =
  savedTheme === 'light' || savedTheme === 'dark'
    ? savedTheme
    : window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';

document.documentElement.dataset.storefrontTheme = theme;
