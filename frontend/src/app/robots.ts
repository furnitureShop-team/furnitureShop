import type { MetadataRoute } from 'next';
import { getSiteUrl } from '@/lib/seo/metadata';

/**
 * Everything public may be crawled. Private pages (cart, checkout, account,
 * admin) are not blocked here on purpose: they carry noindex, which crawlers
 * can only read if they may fetch the page. robots.txt is not access control;
 * private data is protected by the API. /api/ is the backend proxy, not pages.
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const siteUrl = await getSiteUrl();
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/'] }],
    ...(siteUrl && { sitemap: `${siteUrl}/sitemap.xml`, host: siteUrl }),
  };
}
