import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const apiUrlString = process.env.API_URL_SERVER || "http://localhost:3001";
const apiUrl = new URL(apiUrlString);

if (apiUrl.protocol !== "http:" && apiUrl.protocol !== "https:") {
  throw new Error("API_URL_SERVER must use HTTP or HTTPS");
}

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: apiUrl.protocol === "https:" ? "https" : "http",
        hostname: apiUrl.hostname,
        port: apiUrl.port,
        pathname: "/static/**",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
    ],
    dangerouslyAllowLocalIP: process.env.NODE_ENV === "development",
  },

  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiUrlString}/:path*`,
      },
    ];
  },
};

export default withNextIntl(nextConfig);