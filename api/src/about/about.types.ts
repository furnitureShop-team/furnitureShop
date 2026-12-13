export const ABOUT_PAGE_ID = 'main';

export const ABOUT_LOCALES = ['ru', 'ky', 'en'] as const;

export type AboutLocale = (typeof ABOUT_LOCALES)[number];

export interface LocalizedText {
  ru: string;
  ky: string;
  en: string;
}
