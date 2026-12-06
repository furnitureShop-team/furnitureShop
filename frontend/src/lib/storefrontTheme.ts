export type StorefrontTheme = 'light' | 'dark';

export const STOREFRONT_THEME_STORAGE_KEY = 'baha-storefront-theme';

export const STOREFRONT_THEME_INIT_SCRIPT = `
(() => {
  let savedTheme = null;

  try {
    savedTheme = localStorage.getItem(${JSON.stringify(STOREFRONT_THEME_STORAGE_KEY)});
  } catch {
    // Use the system preference when storage is unavailable.
  }

  const theme =
    savedTheme === 'light' || savedTheme === 'dark'
      ? savedTheme
      : window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';

  document.documentElement.dataset.storefrontTheme = theme;
})();
`;
