import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import {
  getImageRemotePatterns,
  imageApiUrl,
} from './src/lib/imageRemotePatterns';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  // Render <title>, canonical, hreflang and Open Graph in the initial <head>
  // for every client, not streamed after the first bytes: crawlers and link
  // previews must not depend on JavaScript to see them.
  htmlLimitedBots: /.*/,

  images: {
    remotePatterns: getImageRemotePatterns(),
    dangerouslyAllowLocalIP: process.env.NODE_ENV === 'development',
  },

  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${imageApiUrl}/:path*`,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
