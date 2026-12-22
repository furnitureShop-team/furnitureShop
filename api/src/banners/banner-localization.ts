import type { Banner } from '@prisma/client';
import {
  resolveCatalogText,
  type SupportedLocale,
} from '../common/utils/localized-catalog-text.js';

export const publicBannerSelect = {
  id: true,
  placement: true,
  title: true,
  titleKy: true,
  titleEn: true,
  subtitle: true,
  subtitleKy: true,
  subtitleEn: true,
  buttonText: true,
  buttonTextKy: true,
  buttonTextEn: true,
  image: true,
  alt: true,
  altKy: true,
  altEn: true,
  link: true,
  sortOrder: true,
  startsAt: true,
  endsAt: true,
} as const;

type PublicBannerSource = Pick<Banner, keyof typeof publicBannerSelect>;

export type LocalizedBanner = Pick<
  Banner,
  'id' | 'placement' | 'image' | 'link' | 'sortOrder' | 'startsAt' | 'endsAt'
> & {
  title: string;
  subtitle: string | null;
  buttonText: string | null;
  alt: string | null;
};

/**
 * Texts in the requested language. A missing translation falls back to the
 * Russian base text, so a banner never renders with an empty title.
 */
export function localizeBanner(
  banner: PublicBannerSource,
  locale: SupportedLocale,
): LocalizedBanner {
  const text = (
    base: string | null,
    ky: string | null,
    en: string | null,
  ): string | null => resolveCatalogText(locale, { ru: base, ky, en }, base);

  return {
    id: banner.id,
    placement: banner.placement,
    title: text(banner.title, banner.titleKy, banner.titleEn) ?? banner.title,
    subtitle: text(banner.subtitle, banner.subtitleKy, banner.subtitleEn),
    buttonText: text(
      banner.buttonText,
      banner.buttonTextKy,
      banner.buttonTextEn,
    ),
    alt: text(banner.alt, banner.altKy, banner.altEn),
    image: banner.image,
    link: banner.link,
    sortOrder: banner.sortOrder,
    startsAt: banner.startsAt,
    endsAt: banner.endsAt,
  };
}
