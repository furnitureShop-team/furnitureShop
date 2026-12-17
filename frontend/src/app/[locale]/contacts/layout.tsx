import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { buildPageMetadata, pageLocale } from '@/lib/seo/metadata';

// The contacts page is a client component, so its metadata lives here.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await pageLocale(params);
  const [contacts, seo] = await Promise.all([
    getTranslations({ locale, namespace: 'Contacts' }),
    getTranslations({ locale, namespace: 'Seo.contacts' }),
  ]);
  return buildPageMetadata({
    locale,
    path: '/contacts',
    title: contacts('title'),
    description: seo('description'),
  });
}

export default function ContactsLayout({ children }: { children: ReactNode }) {
  return children;
}
