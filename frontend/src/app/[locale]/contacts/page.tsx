import { getTranslations } from 'next-intl/server';

export default async function ContactsPage() {
  const t = await getTranslations('Contacts');

  return (
    <div className="mx-auto min-h-[60vh] max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16">
      <div className="rounded-3xl bg-white p-5 shadow-sm sm:p-8 lg:p-12">
        <h1 className="text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">
          {t('title')}
        </h1>

        <p className="mt-4 text-gray-600">{t('subtitle')}</p>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 sm:gap-6">
          <div className="min-w-0 rounded-2xl border border-gray-100 p-4 sm:p-6">
            <span className="text-sm font-medium text-gray-400">
              {t('addressLabel')}
            </span>
            <p className="mt-1 break-words text-base font-semibold text-charcoal sm:text-lg">
              {t('addressValue')}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-gray-100 p-4 sm:p-6">
            <span className="text-sm font-medium text-gray-400">
              {t('phoneLabel')}
            </span>
            <p className="mt-1 break-words text-base font-semibold text-charcoal sm:text-lg">
              {t('phoneValue')}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-gray-100 p-4 sm:p-6">
            <span className="text-sm font-medium text-gray-400">
              {t('emailLabel')}
            </span>
            <p className="mt-1 break-words text-base font-semibold text-charcoal sm:text-lg">
              {t('emailValue')}
            </p>
          </div>

          <div className="min-w-0 rounded-2xl border border-gray-100 p-4 sm:p-6">
            <span className="text-sm font-medium text-gray-400">
              {t('hoursLabel')}
            </span>
            <p className="mt-1 break-words text-base font-semibold text-charcoal sm:text-lg">
              {t('hoursValue')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
