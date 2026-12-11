import type { RemotePattern } from 'next/dist/shared/lib/image-config';
import { hasRemoteMatch } from 'next/dist/shared/lib/match-remote-pattern';

export const imageApiUrl =
  process.env.API_URL_SERVER || 'http://localhost:3001';

export function getImageRemotePatterns(
  apiOrigin = imageApiUrl,
  publicOrigin = process.env.PUBLIC_API_URL || apiOrigin,
): RemotePattern[] {
  const apiUrl = new URL(apiOrigin);
  const assetUrl = new URL(publicOrigin);

  if (/[?#]/u.test(apiOrigin) || /[?#]/u.test(publicOrigin)) {
    throw new Error(
      'API origins must not contain query or fragment delimiters',
    );
  }

  for (const url of [apiUrl, assetUrl]) {
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      throw new Error(
        'API_URL_SERVER and PUBLIC_API_URL must be HTTP(S) origins without paths',
      );
    }
  }

  return [
    {
      protocol: assetUrl.protocol === 'https:' ? 'https' : 'http',
      hostname: assetUrl.hostname,
      port: assetUrl.port,
      pathname: '/static/**',
    },
    {
      protocol: 'https',
      hostname: 'images.unsplash.com',
      pathname: '/**',
    },
  ];
}

export function prepareBannerImage(
  src: string,
  remotePatterns: RemotePattern[],
): { image: string | null; unoptimized: boolean } {
  if (src.startsWith('/') && !src.startsWith('//')) {
    return { image: src, unoptimized: false };
  }

  const url = URL.parse(src);

  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    return { image: null, unoptimized: false };
  }

  return {
    image: url.href,
    unoptimized: !hasRemoteMatch([], remotePatterns, url),
  };
}
