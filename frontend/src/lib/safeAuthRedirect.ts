import { routing } from '@/i18n/routing';

type Locale = (typeof routing.locales)[number];

export function getLocaleFromPath(pathname: string): Locale {
  const segment = pathname.split('/')[1];

  return (
    routing.locales.find((locale) => locale === segment) ??
    routing.defaultLocale
  );
}

export function getSafeReturnPath(
  value: string | null,
  locale: Locale,
): string {
  const fallback = `/${locale}`;

  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\u0000-\u001F\u007F\\]/.test(value)
  ) {
    return fallback;
  }

  try {
    const url = new URL(value, 'https://local.invalid');

    if (url.origin !== 'https://local.invalid') {
      return fallback;
    }

    const decodedPath = decodeURIComponent(url.pathname);

    if (
      /%(?:2f|5c)/i.test(url.pathname) ||
      /%(?:2f|5c)/i.test(decodedPath) ||
      decodedPath.includes('//') ||
      /[\u0000-\u001F\u007F\\]/.test(decodedPath)
    ) {
      return fallback;
    }

    const localePrefix = `/${locale}`;

    if (
      url.pathname !== localePrefix &&
      !url.pathname.startsWith(`${localePrefix}/`)
    ) {
      return fallback;
    }

    if (
      url.pathname === `${localePrefix}/login` ||
      url.pathname.startsWith(`${localePrefix}/login/`)
    ) {
      return fallback;
    }

    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
