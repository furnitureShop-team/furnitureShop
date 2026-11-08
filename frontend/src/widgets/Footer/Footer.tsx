import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import Image from 'next/image';

export const Footer = () => {
  const t = useTranslations('Footer');
  const tNav = useTranslations('Nav');

  return (
    <footer
      id="footer"
      className="bg-charcoal text-gray-400 pt-16 pb-8 border-t border-gray-800"
    >
      <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-10">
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
              <span className="text-xl font-extrabold text-white tracking-tight">
                {tNav('brandName')}
              </span>
              <span className="text-[11px] font-bold uppercase tracking-widest text-gray-400">
                {t('contactsTitle')}
              </span>
            </div>
          </Link>

          <p className="mt-4 text-sm text-gray-400 leading-relaxed">
            {t('tagline')}
          </p>
        </div>

        <div>
          <h4 className="text-brand font-semibold mb-4 text-sm">
            {t('forCustomers')}
          </h4>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/catalog" className="hover:text-white transition">
                {t('catalog')}
              </Link>
            </li>
            <li>
              <Link href="/catalog" className="hover:text-white transition">
                {t('categories')}
              </Link>
            </li>
            <li>
              <Link
                href="/catalog?sale=true"
                className="hover:text-white transition"
              >
                {t('promotions')}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-brand font-semibold mb-4 text-sm">
            {t('company')}
          </h4>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/about" className="hover:text-white transition">
                {t('about')}
              </Link>
            </li>
            <li>
              <Link href="/contacts" className="hover:text-white transition">
                {t('contacts')}
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-brand font-semibold mb-4 text-sm">
            {t('contactsTitle')}
          </h4>
          <div className="space-y-2 text-sm">
            <p className="text-white font-medium">+996 (555) 12-34-56</p>
            <p>info@baha-furniture.kg</p>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 mt-16 pt-6 border-t border-gray-800/60 text-center text-xs text-gray-500">
        {t('copyright')}
      </div>
    </footer>
  );
};
