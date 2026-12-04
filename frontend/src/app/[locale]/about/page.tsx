import { getLocale, getTranslations } from 'next-intl/server';
import { getAboutContent } from '@/lib/serverApi';
import type { AboutContent, AboutLocale } from '@/types/about';

const isAboutLocale = (locale: string): locale is AboutLocale => {
  return locale === 'ru' || locale === 'ky' || locale === 'en';
};

export default async function AboutPage() {
  const [t, currentLocale] = await Promise.all([
    getTranslations('About'),
    getLocale(),
  ]);

  const locale = isAboutLocale(currentLocale) ? currentLocale : 'ru';

  let content: AboutContent;

  try {
    content = await getAboutContent(locale);
  } catch (error) {
    console.error(
      'Failed to load About page from API. Using translation fallback:',
      error,
    );

    content = {
      title: t('title'),
      description: t('description'),
      highlights: [
        {
          id: 'feature-1',
          title: t('feature1Title'),
          description: t('feature1Desc'),
          sortOrder: 0,
        },
        {
          id: 'feature-2',
          title: t('feature2Title'),
          description: t('feature2Desc'),
          sortOrder: 1,
        },
        {
          id: 'feature-3',
          title: t('feature3Title'),
          description: t('feature3Desc'),
          sortOrder: 2,
        },
      ],
    };
  }

  return (
    <div className="mx-auto min-h-[60vh] max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
      <div className="rounded-3xl bg-white p-5 shadow-sm sm:p-8 lg:p-12">
        <h1 className="text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">
          {content.title}
        </h1>

        <p className="mt-5 text-base leading-7 text-gray-600 sm:mt-6 sm:text-lg sm:leading-8">
          {content.description}
        </p>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 lg:gap-8">
          {content.highlights.map((highlight) => (
            <div
              key={highlight.id}
              className="rounded-2xl bg-bone p-4 sm:p-5 lg:p-6"
            >
              <h2 className="text-lg font-semibold text-charcoal sm:text-xl">
                {highlight.title}
              </h2>

              <p className="mt-2 break-words text-sm text-gray-600">
                {highlight.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
