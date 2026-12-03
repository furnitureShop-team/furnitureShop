'use client';

import { useTranslations } from 'next-intl';
import type { StoreContactType } from '@/lib/contactsApi';
import { SocialLinks } from '@/components/SocialLinks';
import { useStoreContacts } from '@/providers/StoreContactsProvider';

export default function ContactsPage() {
  const t = useTranslations('Contacts');
  const { data, isLoading } = useStoreContacts();

  const getContactLabel = (type: StoreContactType) => {
    switch (type) {
      case 'PHONE':
        return t('phoneLabel');
      case 'EMAIL':
        return t('emailLabel');
      case 'ADDRESS':
        return t('addressLabel');
      case 'BUSINESS_HOURS':
        return t('hoursLabel');
    }
  };

  const getContactHref = (type: StoreContactType, value: string) => {
    if (type === 'PHONE') {
      return `tel:${value.replace(/[^\d+]/gu, '')}`;
    }

    if (type === 'EMAIL') {
      return `mailto:${value}`;
    }

    return null;
  };

  return (
    <div
      aria-busy={isLoading}
      className="mx-auto min-h-[60vh] max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-16"
    >
      <div className="rounded-3xl bg-white p-5 shadow-sm sm:p-8 lg:p-12">
        <h1 className="text-3xl font-bold tracking-tight text-charcoal sm:text-4xl">
          {t('title')}
        </h1>

        <p className="mt-4 text-gray-600">{t('subtitle')}</p>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 sm:gap-6">
          {data.contacts.map((contact) => {
            const href = getContactHref(contact.type, contact.value);

            return (
              <div
                key={contact.id}
                className="min-w-0 rounded-2xl border border-gray-100 p-4 sm:p-6"
              >
                <span className="text-sm font-medium text-gray-400">
                  {getContactLabel(contact.type)}
                </span>

                {href ? (
                  <a
                    href={href}
                    className="mt-1 block break-words text-base font-semibold text-charcoal hover:underline sm:text-lg"
                  >
                    {contact.value}
                  </a>
                ) : (
                  <p className="mt-1 break-words text-base font-semibold text-charcoal sm:text-lg">
                    {contact.value}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-8 text-charcoal">
          <SocialLinks links={data.socialLinks} />
        </div>
      </div>
    </div>
  );
}
