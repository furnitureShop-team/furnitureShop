import 'server-only';

import type { Metadata } from 'next';
import { connection } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { isLocale, routing, type Locale } from '@/i18n/routing';
import {
  OG_LOCALES,
  absoluteImageUrl,
  buildAlternates,
  normalizeSiteUrl,
} from './core.ts';

/** Shown when a page has no image of its own (public/baha_logo_dark.png). */
const FALLBACK_IMAGE_PATH = '/baha_logo_dark.png';
const isProduction = process.env.NODE_ENV === 'production';

let missingSiteUrlReported = false;

/**
 * Public origin of the storefront from SITE_URL, read at request time (the
 * same image runs with different domains). Without it canonical, hreflang,
 * og:url and the sitemap are left out instead of pointing to a wrong host.
 */
export async function getSiteUrl(): Promise<string | null> {
  await connection();
  const siteUrl = normalizeSiteUrl(process.env.SITE_URL, {
    allowLoopback: !isProduction,
  });
  if (!siteUrl && isProduction && !missingSiteUrlReported) {
    missingSiteUrlReported = true;
    console.warn(
      '[SEO] SITE_URL is not set or invalid: canonical, hreflang, Open Graph URLs and sitemap.xml are disabled',
    );
  }
  return siteUrl;
}

/** Absolute URL of an image returned by the API (absolute or relative). */
export function apiImageUrl(url: string | null | undefined): string | null {
  const origin = normalizeSiteUrl(
    process.env.PUBLIC_API_URL || process.env.API_URL_SERVER,
    { allowLoopback: !isProduction },
  );
  return absoluteImageUrl(url, origin);
}

export async function pageLocale(
  params: Promise<{ locale: string }>,
): Promise<Locale> {
  const { locale } = await params;
  return isLocale(locale) ? locale : routing.defaultLocale;
}

export interface PageSeo {
  locale: Locale;
  /** Path without the locale prefix, e.g. "/" or "/catalog/<id>". */
  path: string;
  /** Normalized query that is part of the canonical URL. */
  query?: URLSearchParams;
  /** Page title; the layout template appends the brand unless absolute. */
  title: string;
  absoluteTitle?: boolean;
  description: string;
  /** Absolute image URL; the brand logo is used when it is missing. */
  image?: { url: string; alt: string } | null;
  /** Public but not worth indexing (e.g. an unknown category). */
  noindex?: boolean;
}

/**
 * Title, description, canonical, hreflang, Open Graph and Twitter card of a
 * public page, built the same way for every page.
 */
export async function buildPageMetadata(seo: PageSeo): Promise<Metadata> {
  const [siteUrl, nav] = await Promise.all([
    getSiteUrl(),
    getTranslations({ locale: seo.locale, namespace: 'Nav' }),
  ]);
  const brand = nav('brandName');
  const fullTitle = seo.absoluteTitle ? seo.title : `${seo.title} | ${brand}`;
  const alternates =
    siteUrl && !seo.noindex
      ? buildAlternates(siteUrl, seo.locale, seo.path, routing, seo.query)
      : null;
  const image =
    seo.image ??
    (siteUrl ? { url: `${siteUrl}${FALLBACK_IMAGE_PATH}`, alt: brand } : null);

  return {
    title: seo.absoluteTitle ? { absolute: seo.title } : seo.title,
    description: seo.description,
    ...(alternates && {
      alternates: {
        canonical: alternates.canonical,
        languages: alternates.languages,
      },
    }),
    ...(seo.noindex && { robots: { index: false, follow: true } }),
    openGraph: {
      type: 'website',
      siteName: brand,
      locale: OG_LOCALES[seo.locale],
      alternateLocale: routing.locales
        .filter((locale) => locale !== seo.locale)
        .map((locale) => OG_LOCALES[locale]),
      title: fullTitle,
      description: seo.description,
      ...(alternates && { url: alternates.canonical }),
      ...(image && { images: [{ url: image.url, alt: image.alt }] }),
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: fullTitle,
      description: seo.description,
      ...(image && { images: [image.url] }),
    },
  };
}

export type PrivatePage =
  | 'cart'
  | 'checkout'
  | 'login'
  | 'register'
  | 'forgotPassword'
  | 'resetPassword'
  | 'orderConfirmation'
  | 'favorites'
  | 'admin';

/**
 * Private pages (account, checkout, admin): a title and noindex, no canonical
 * or social metadata. They stay crawlable in robots.txt so that search
 * engines can read the noindex; access is protected by the API, not robots.
 */
export async function privateMetadata(
  locale: Locale,
  page: PrivatePage,
): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'Seo.private' });
  return { title: t(page), robots: { index: false, follow: false } };
}

/** generateMetadata for the layout of a private route segment. */
export function privateSegmentMetadata(page: PrivatePage) {
  return async ({
    params,
  }: {
    params: Promise<{ locale: string }>;
  }): Promise<Metadata> => privateMetadata(await pageLocale(params), page);
}
