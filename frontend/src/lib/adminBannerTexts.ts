// Optional banner texts: the hero subtitle / button and ky/en translations.
// Base fields (title, alt, subtitle, buttonText) are Russian; an empty
// translation means "use the Russian text" on the storefront.

export const BANNER_PLACEMENTS = ['SLIDER', 'HERO'] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];

export const BANNER_TEXT_FIELDS = [
  'titleKy',
  'titleEn',
  'subtitle',
  'subtitleKy',
  'subtitleEn',
  'buttonText',
  'buttonTextKy',
  'buttonTextEn',
  'altKy',
  'altEn',
] as const;

export type BannerTextField = (typeof BANNER_TEXT_FIELDS)[number];
export type BannerTexts = Record<BannerTextField, string | null>;
export type BannerTextDraft = Record<BannerTextField, string>;

/** Fields shown only for the hero (the slider shows title and image only). */
export const HERO_ONLY_FIELDS: readonly BannerTextField[] = [
  'subtitle',
  'subtitleKy',
  'subtitleEn',
  'buttonText',
  'buttonTextKy',
  'buttonTextEn',
];

export const BANNER_TEXT_LIMITS: Record<BannerTextField, number> = {
  titleKy: 255,
  titleEn: 255,
  subtitle: 500,
  subtitleKy: 500,
  subtitleEn: 500,
  buttonText: 60,
  buttonTextKy: 60,
  buttonTextEn: 60,
  altKy: 255,
  altEn: 255,
};

export function emptyBannerTexts(): BannerTextDraft {
  return Object.fromEntries(
    BANNER_TEXT_FIELDS.map((field) => [field, '']),
  ) as BannerTextDraft;
}

export function bannerTextsFrom(
  banner: Partial<BannerTexts> | null | undefined,
): BannerTextDraft {
  const draft = emptyBannerTexts();
  for (const field of BANNER_TEXT_FIELDS) draft[field] = banner?.[field] ?? '';
  return draft;
}

function isVisible(field: BannerTextField, placement: BannerPlacement) {
  return placement === 'HERO' || !HERO_ONLY_FIELDS.includes(field);
}

/**
 * Texts to send. For a new banner: only filled visible fields. For an edit:
 * only fields that changed (blank becomes null to clear a translation); hero
 * texts are cleared when a hero becomes a slider banner.
 */
export function bannerTextsPayload(
  draft: BannerTextDraft,
  placement: BannerPlacement,
  original?: Partial<BannerTexts> | null,
): Partial<BannerTexts> {
  const payload: Partial<BannerTexts> = {};
  for (const field of BANNER_TEXT_FIELDS) {
    const value = isVisible(field, placement) ? draft[field].trim() : '';
    if (!original) {
      if (value) payload[field] = value;
      continue;
    }
    const previous = original[field] ?? '';
    if (value !== previous) payload[field] = value || null;
  }
  return payload;
}

/** Locales that have at least one translated text, for the admin list. */
export function translatedLocales(banner: Partial<BannerTexts>) {
  const has = (suffix: 'Ky' | 'En') =>
    BANNER_TEXT_FIELDS.some(
      (field) => field.endsWith(suffix) && Boolean(banner[field]?.trim()),
    );
  return { ky: has('Ky'), en: has('En') };
}
