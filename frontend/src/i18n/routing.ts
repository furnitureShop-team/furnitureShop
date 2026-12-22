import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['ru', 'ky', 'en'],
  defaultLocale: 'ru',
  // hreflang is rendered in the HTML by src/lib/seo with canonical URLs; the
  // middleware's Link header would add a second, conflicting set built from
  // the raw request (slug URLs, unnormalized query, internal host).
  alternateLinks: false,
});

export type Locale = (typeof routing.locales)[number];

export function isLocale(value: string): value is Locale {
  return routing.locales.includes(value as Locale);
}
