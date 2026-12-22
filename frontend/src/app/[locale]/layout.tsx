import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import {
  getMessages,
  getTranslations,
  setRequestLocale,
} from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isLocale, routing } from '@/i18n/routing';
import '../globals.css';
import '../storefront-search.css';
import AuthProvider from '@/providers/AuthProvider';
import SiteLayout from '@/providers/SiteLayout';
import { inter } from '@/app/fonts';
import { STOREFRONT_THEME_INIT_SCRIPT } from '@/lib/storefrontTheme';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// Defaults for every page; pages add their own title, canonical, hreflang and
// Open Graph through buildPageMetadata (src/lib/seo).
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const [nav, seo] = await Promise.all([
    getTranslations({ locale, namespace: 'Nav' }),
    getTranslations({ locale, namespace: 'Seo' }),
  ]);
  const brand = nav('brandName');
  return {
    title: { default: brand, template: `%s | ${brand}` },
    description: seo('defaultDescription'),
    applicationName: brand,
  };
}

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script
          id="storefront-theme-init"
          dangerouslySetInnerHTML={{ __html: STOREFRONT_THEME_INIT_SCRIPT }}
        />
      </head>
      <body
        className={`${inter.variable} bg-bone text-charcoal antialiased flex min-h-screen flex-col`}
      >
        <NextIntlClientProvider messages={messages}>
          <AuthProvider>
            <SiteLayout>{children}</SiteLayout>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
