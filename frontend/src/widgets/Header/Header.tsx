'use client';

import { routing } from '@/i18n/routing';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartStore } from '@/store/useCartStore';
import { AuthButtons } from '@/components/AuthButtons';
import Image from 'next/image';
import { useCartHydrated } from '@/store/useCartHydrated';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useTranslations, useLocale, hasLocale } from 'next-intl';
import { ThemeToggle } from '@/components/ThemeToggle.tsx';
import { useState } from 'react';

export const Header = () => {
  const t = useTranslations('Nav');
  const totalCount = useCartStore((state) => state.getTotalCount());
  const hydrated = useCartHydrated();

  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);

  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null);
  const isMobileMenuOpen = openMenuPath === pathname;

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 rounded-sm';

  const handleLocaleChange = (nextLocale: string) => {
    if (!hasLocale(routing.locales, nextLocale)) return;

    const search = window.location.search;
    const targetPath = search ? `${pathname}${search}` : pathname;

    router.replace(targetPath, { locale: nextLocale });
  };

  const closeMobileMenu = () => {
    setOpenMenuPath(null);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-gray-100 bg-white">
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 xl:h-20">
        <Link
          href="/"
          className={`flex min-w-0 items-center gap-2 sm:gap-3 ${focusClass}`}
        >
          <Image
            src="/baha_logo_dark.png"
            alt={t('brandName')}
            width={56}
            height={56}
            priority
            className="h-10 w-10 shrink-0 rounded-full object-cover sm:h-14 sm:w-14"
          />

          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-base font-extrabold tracking-tight text-gray-900 sm:text-xl">
              {t('brandName')}
            </span>
            <span className="hidden text-[11px] font-bold uppercase tracking-widest text-gray-600 sm:block">
              {t('logoSubtitle')}
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-8 text-sm font-semibold text-gray-900 xl:flex">
          <Link
            href="/catalog"
            className={`transition hover:text-brand ${focusClass}`}
          >
            {t('catalog')}
          </Link>

          <Link
            href="/catalog?new=true"
            className={`transition hover:text-brand ${focusClass}`}
          >
            {t('newArrivals')}
          </Link>

          <Link
            href="/catalog?sale=true"
            className={`transition hover:text-brand ${focusClass}`}
          >
            {t('promotions')}
          </Link>

          <Link
            href="/contacts"
            className={`transition hover:text-brand ${focusClass}`}
          >
            {t('contacts')}
          </Link>

          {(user?.role === 'WAREHOUSE' || user?.role === 'ADMIN') && (
            <Link
              href="/admin/warehouse"
              className={`transition hover:text-brand ${focusClass}`}
            >
              {t('warehouse')}
            </Link>
          )}
        </nav>

        <div className="flex shrink-0 items-center gap-2 text-gray-700 sm:gap-3">
          <select
            value={locale}
            onChange={(event) => handleLocaleChange(event.target.value)}
            className={`w-12 cursor-pointer rounded-lg border border-gray-200 bg-white px-1 py-1 text-xs hover:border-brand sm:w-auto sm:px-2 sm:text-sm ${focusClass}`}
            aria-label={t('language')}
          >
            {routing.locales.map((availableLocale) => (
              <option key={availableLocale} value={availableLocale}>
                {availableLocale.toUpperCase()}
              </option>
            ))}
          </select>

          <ThemeToggle />

          <button
            className={`hidden transition hover:text-brand xl:inline-flex ${focusClass}`}
            aria-label={t('search')}
            type="button"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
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
            className={`hidden transition hover:text-brand xl:inline-flex ${focusClass}`}
            aria-label={t('favorites')}
            type="button"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
              />
            </svg>
          </button>

          <div className="hidden xl:block">
            <AuthButtons />
          </div>

          <Link
            href="/cart"
            className={`relative inline-flex shrink-0 transition hover:text-brand ${focusClass}`}
            aria-label={t('cart')}
          >
            <svg
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
              />
            </svg>

            {hydrated && totalCount > 0 && (
              <span className="absolute -right-2 -top-2 flex h-4 w-4 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-charcoal">
                {totalCount}
              </span>
            )}
          </Link>

          <button
            type="button"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-gray-100 xl:hidden ${focusClass}`}
            aria-label={isMobileMenuOpen ? t('closeMenu') : t('openMenu')}
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setOpenMenuPath(isMobileMenuOpen ? null : pathname)}
          >
            <svg
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              {isMobileMenuOpen ? (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M6 6l12 12M18 6L6 18"
                />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 6h16M4 12h16M4 18h16"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      <div
        id="mobile-navigation"
        className={`border-t border-gray-100 px-4 py-4 xl:hidden ${
          isMobileMenuOpen ? 'block' : 'hidden'
        }`}
      >
        <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3 text-center text-sm font-semibold text-gray-900">
          <Link
            href="/catalog"
            onClick={closeMobileMenu}
            className={`hover:text-brand ${focusClass}`}
          >
            {t('catalog')}
          </Link>

          <Link
            href="/catalog?new=true"
            onClick={closeMobileMenu}
            className={`hover:text-brand ${focusClass}`}
          >
            {t('newArrivals')}
          </Link>

          <Link
            href="/catalog?sale=true"
            onClick={closeMobileMenu}
            className={`hover:text-brand ${focusClass}`}
          >
            {t('promotions')}
          </Link>

          <Link
            href="/about"
            onClick={closeMobileMenu}
            className={`hover:text-brand ${focusClass}`}
          >
            {t('about')}
          </Link>

          <Link
            href="/contacts"
            onClick={closeMobileMenu}
            className={`hover:text-brand ${focusClass}`}
          >
            {t('contacts')}
          </Link>

          {(user?.role === 'WAREHOUSE' || user?.role === 'ADMIN') && (
            <Link
              href="/admin/warehouse"
              onClick={closeMobileMenu}
              className={`hover:text-brand ${focusClass}`}
            >
              {t('warehouse')}
            </Link>
          )}
        </nav>

        <div className="mt-4 flex items-center justify-center gap-5 text-gray-700">
          <button
            className={`inline-flex transition hover:text-brand ${focusClass}`}
            aria-label={t('search')}
            type="button"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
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
            className={`inline-flex transition hover:text-brand ${focusClass}`}
            aria-label={t('favorites')}
            type="button"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
              />
            </svg>
          </button>
        </div>

        <div className="mt-4 flex justify-center border-t border-gray-100 pt-4">
          <AuthButtons />
        </div>
      </div>
    </header>
  );
};
