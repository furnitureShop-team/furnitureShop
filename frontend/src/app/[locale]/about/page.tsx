import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { toDescription } from '@/lib/seo/core';
import { buildPageMetadata, pageLocale } from '@/lib/seo/metadata';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const locale = await pageLocale(params);
  const t = await getTranslations({ locale, namespace: 'About' });
  return buildPageMetadata({
    locale,
    path: '/about',
    title: t('title'),
    description: toDescription(t('description')),
  });
}

export default async function AboutPage() {
  const t = await getTranslations('About');

  return (
    <div className="mx-auto min-h-[60vh] max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
      <div className="rounded-3xl bg-white p-5 shadow-sm sm:p-8 lg:p-12">
        <h1 className="text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">
          {t('title')}
        </h1>

        <p className="mt-5 text-base leading-7 text-gray-600 sm:mt-6 sm:text-lg sm:leading-8">
          {t('description')}
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 lg:gap-8">
          <div className="rounded-2xl bg-bone p-4 sm:p-5 lg:p-6">
            <h2 className="text-lg font-semibold text-charcoal sm:text-xl">
              {t('feature1Title')}
            </h2>
            <p className="mt-2 break-words text-sm text-gray-600">
              {t('feature1Desc')}
            </p>
          </div>

          <div className="rounded-2xl bg-bone p-4 sm:p-5 lg:p-6">
            <h2 className="text-lg font-semibold text-charcoal sm:text-xl">
              {t('feature2Title')}
            </h2>
            <p className="mt-2 break-words text-sm text-gray-600">
              {t('feature2Desc')}
            </p>
          </div>

          <div className="rounded-2xl bg-bone p-4 sm:p-5 lg:p-6">
            <h2 className="text-lg font-semibold text-charcoal sm:text-xl">
              {t('feature3Title')}
            </h2>
            <p className="mt-2 break-words text-sm text-gray-600">
              {t('feature3Desc')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
