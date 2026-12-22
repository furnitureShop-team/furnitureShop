export const ABOUT_LOCALES = ['ru', 'ky', 'en'] as const;

export type AboutLocale = (typeof ABOUT_LOCALES)[number];

export interface LocalizedText {
  ru: string;
  ky: string;
  en: string;
}

export interface AboutHighlight {
  id: string;
  title: string;
  description: string;
  sortOrder: number;
}

export interface AboutContent {
  title: string;
  description: string;
  highlights: AboutHighlight[];
}

export interface AdminAboutHighlight {
  id: string;
  title: LocalizedText;
  description: LocalizedText;
  sortOrder: number;
}

export interface AdminAboutPage {
  id: string;
  title: LocalizedText;
  description: LocalizedText;
  highlights: AdminAboutHighlight[];
}
