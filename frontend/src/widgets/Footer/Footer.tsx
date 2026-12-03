import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import Image from 'next/image';
import type { StoreContactType } from '@/lib/contactsApi';
import { useStoreContacts } from '@/providers/StoreContactsProvider';
import { SocialLinks } from '@/components/SocialLinks';

export const Footer = () => {
  const t = useTranslations('Footer');
  const tNav = useTranslations('Nav');
  const tContacts = useTranslations('Contacts');
  const { data } = useStoreContacts();

  const getContactLabel = (type: StoreContactType) => {
    switch (type) {
      case 'PHONE':
        return tContacts('phoneLabel');
      case 'EMAIL':
        return tContacts('emailLabel');
      case 'ADDRESS':
        return tContacts('addressLabel');
      case 'BUSINESS_HOURS':
        return tContacts('hoursLabel');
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
    <footer
      id="footer"
      className="border-t border-gray-800 bg-charcoal pt-10 pb-6 text-gray-400 sm:pt-16 sm:pb-8"
    >
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 sm:grid-cols-2 sm:gap-10 sm:px-6 lg:grid-cols-4">
        <div>
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/baha_logo_dark.png"
              alt={tNav('brandName')}
              width={56}
              height={56}
              className="h-14 w-14 rounded-full object-cover"
            />

            <div className="flex flex-col leading-tight">
              <span className="text-xl font-extrabold tracking-tight text-white">
                {tNav('brandName')}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-widest text-gray-400">
                {t('contactsTitle')}
              </span>
            </div>
          </Link>

          <p className="mt-4 text-sm leading-relaxed text-gray-400">
            {t('tagline')}
          </p>
        </div>

        <div>
          <h4 className="mb-4 text-sm font-semibold text-brand">
            {t('forCustomers')}
          </h4>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/catalog" className="transition hover:text-white">
                {t('catalog')}
              </Link>
            </li>
            <li>
              <Link href="/catalog" className="transition hover:text-white">
                {t('categories')}
              </Link>
            </li>
            <li>
              <Link
                href="/catalog?sale=true"
                className="transition hover:text-white"
              >
                {t('promotions')}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="mb-4 text-sm font-semibold text-brand">
            {t('company')}
          </h4>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/about" className="transition hover:text-white">
                {t('about')}
              </Link>
            </li>
            <li>
              <Link href="/contacts" className="transition hover:text-white">
                {t('contacts')}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="mb-4 text-sm font-semibold text-brand">
            {t('contactsTitle')}
          </h4>

          <div className="space-y-3 text-sm">
            {data.contacts.map((contact) => {
              const href = getContactHref(contact.type, contact.value);

              return (
                <div key={contact.id}>
                  <p className="text-xs text-gray-500">
                    {getContactLabel(contact.type)}
                  </p>
                  {href ? (
                    <a
                      href={href}
                      className="break-words font-medium text-white hover:underline"
                    >
                      {contact.value}
                    </a>
                  ) : (
                    <p className="break-words font-medium text-white">
                      {contact.value}
                    </p>
                  )}
                </div>
              );
            })}

            <SocialLinks links={data.socialLinks} />
          </div>
        </div>
      </div>

      <div className="mx-auto mt-10 max-w-7xl border-t border-gray-800/60 px-4 pt-6 text-center text-xs text-gray-500 sm:mt-16 sm:px-6">
        {t('copyright')}
      </div>
    </footer>
  );
};
