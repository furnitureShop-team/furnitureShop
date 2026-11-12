'use client';

import { routing } from '@/i18n/routing';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartStore } from '@/store/useCartStore';
import { AuthButtons } from '@/components/AuthButtons';
import Image from 'next/image';
import { useCartHydrated } from '@/store/useCartHydrated';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useTranslations, useLocale, hasLocale } from 'next-intl';
import { ThemeToggle } from "@/components/ThemeToggle.tsx";

export const Header = () => {
  const t = useTranslations('Nav');
  const totalCount = useCartStore((state) => state.getTotalCount());
  const hydrated = useCartHydrated();

  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 rounded-sm';

  return (
    <header className="w-full bg-white border-b border-gray-100 sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
        <Link href="/" className={`flex items-center gap-3 ${focusClass}`}>
          <Image
            src="/baha_logo_dark.png"
            alt={t('brandName')}
            width={56}
            height={56}
            priority
            className="h-14 w-14 rounded-full object-cover"
          />
          <div className="flex flex-col leading-tight">
            <span className="text-xl font-extrabold text-gray-900 tracking-tight">
              {t('brandName')}
            </span>
            <span className="text-[11px] font-bold uppercase tracking-widest text-gray-600">
              {t('logoSubtitle')}
            </span>
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-gray-900">
          <Link
            href="/catalog"
            className={`hover:text-brand transition ${focusClass}`}
          >
            {t('catalog')}
          </Link>
          <Link
            href="/catalog?new=true"
            className={`hover:text-brand transition ${focusClass}`}
          >
            {t('newArrivals')}
          </Link>
          <Link
            href="/catalog?sale=true"
            className={`hover:text-brand transition ${focusClass}`}
          >
            {t('promotions')}
          </Link>
          <Link
            href="/contacts"
            className={`hover:text-brand transition ${focusClass}`}
          >
            {t('contacts')}
          </Link>
          {(user?.role === 'WAREHOUSE' || user?.role === 'ADMIN') && (
            <Link
              href="/admin/warehouse"
              className={`hover:text-brand transition ${focusClass}`}
            >
              {t('warehouse')}
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-4 text-gray-700">
          <select
            value={locale}
            onChange={(e) => {
              const nextLocale = e.target.value;
              if (hasLocale(routing.locales, nextLocale)) {
                const search =
                  typeof window !== 'undefined' ? window.location.search : '';
                const targetPath = search ? `${pathname}${search}` : pathname;
                router.replace(targetPath, { locale: nextLocale });
              }
            }}
            className={`text-sm border border-gray-200 rounded-lg px-2 py-1 bg-white hover:border-brand cursor-pointer ${focusClass}`}
            aria-label={t('language')}
          >
            {routing.locales.map((loc) => (
              <option key={loc} value={loc}>
                {loc.toUpperCase()}
              </option>
            ))}
          </select>

          <ThemeToggle />

          <button
            className={`hover:text-brand transition ${focusClass}`}
            aria-label={t('search')}
            type="button"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </button>

          <button
            className={`hover:text-brand transition ${focusClass}`}
            aria-label={t('favorites')}
            type="button"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
              />
            </svg>
          </button>

          <AuthButtons />

          <Link
            href="/cart"
            className={`relative hover:text-brand transition ${focusClass}`}
            aria-label={t('cart')}
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
              />
            </svg>
            {hydrated && totalCount > 0 && (
              <span className="absolute -top-2 -right-2 bg-brand text-charcoal text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                {totalCount}
              </span>
            )}
          </Link>
        </div>
      </div>
    </header>
  );
};
