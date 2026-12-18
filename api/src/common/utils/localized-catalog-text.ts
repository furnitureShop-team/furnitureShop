export const supportedLocales = ['ru', 'ky', 'en'] as const;

export type SupportedLocale = (typeof supportedLocales)[number];

export type CatalogTranslations = Partial<
  Record<SupportedLocale, string | null | undefined>
>;

export function normalizeCatalogLocale(locale?: string): SupportedLocale {
  return supportedLocales.includes(locale as SupportedLocale)
    ? (locale as SupportedLocale)
    : 'ru';
}

export function resolveCatalogText(
  locale: SupportedLocale,
  translations: CatalogTranslations,
  fallback: string | null,
): string | null {
  const requestedTranslation = translations[locale]?.trim();
  if (requestedTranslation) return requestedTranslation;

  const russianFallback = translations.ru?.trim();
  if (russianFallback) return russianFallback;

  return fallback;
}
