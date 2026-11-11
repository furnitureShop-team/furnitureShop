import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { isLocale, routing } from '@/i18n/routing';
import '../globals.css';
import AuthProvider from '@/providers/AuthProvider';
import SiteLayout from '@/providers/SiteLayout';
import { inter } from '@/app/fonts';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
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
    <html
      lang={locale}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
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
