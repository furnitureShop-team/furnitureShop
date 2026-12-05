import type { RemotePattern } from 'next/dist/shared/lib/image-config';
import { hasRemoteMatch } from 'next/dist/shared/lib/match-remote-pattern';

export const imageApiUrl =
  process.env.API_URL_SERVER || 'http://localhost:3001';

export function getImageRemotePatterns(
  apiOrigin = imageApiUrl,
): RemotePattern[] {
  const apiUrl = new URL(apiOrigin);

  if (apiUrl.protocol !== 'http:' && apiUrl.protocol !== 'https:') {
    throw new Error('API_URL_SERVER must use HTTP or HTTPS');
  }

  return [
    {
      protocol: apiUrl.protocol === 'https:' ? 'https' : 'http',
      hostname: apiUrl.hostname,
      port: apiUrl.port,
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
