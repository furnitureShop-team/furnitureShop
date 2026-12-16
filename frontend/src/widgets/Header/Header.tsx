'use client';

import { routing } from '@/i18n/routing';
import { useAuthStore } from '@/store/useAuthStore';
import { useCartHydrated, useCartStore } from '@/store/useCartStore';
import { AuthButtons } from '@/components/AuthButtons';
import Image from 'next/image';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useTranslations, useLocale, hasLocale } from 'next-intl';
import { ThemeToggle } from '@/components/ThemeToggle';
import { HeaderSearch } from '@/components/search/HeaderSearch';
import { FavoriteIcon } from '@/components/FavoriteToggle';
import { useAccountFavorites } from '@/store/useAccountFavorites';
import {
  useFavoritesStore,
  useGuestFavoritesStatus,
} from '@/store/useFavoritesStore';
import { useEffect, useRef, useState } from 'react';
import { CustomSelect } from '@/components/CustomSelect';

export const Header = () => {
  const t = useTranslations('Nav');
  const totalCount = useCartStore((state) => state.getTotalCount());
  const hydrated = useCartHydrated();
  const favoritesStatus = useGuestFavoritesStatus();
  const savedCount = useFavoritesStore((state) => state.productIds.length);
  const accountFavorites = useAccountFavorites(
    favoritesStatus === 'accountUnavailable',
  );
  const favoritesCount =
    favoritesStatus === 'guest' ? savedCount : (accountFavorites.total ?? 0);

  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);

  const [openMenuPath, setOpenMenuPath] = useState<string | null>(null);
  const isMobileMenuOpen = openMenuPath === pathname;
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isMobileMenuOpen) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;

      const openSelect = document.querySelector(
        '#mobile-navigation [role="combobox"][aria-expanded="true"]',
      );

      if (openSelect) return;

      event.preventDefault();
      setOpenMenuPath(null);
      menuButtonRef.current?.focus();
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isMobileMenuOpen]);

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 rounded-sm';

  const handleLocaleChange = (nextLocale: string) => {
    if (!hasLocale(routing.locales, nextLocale)) return;
    setOpenMenuPath(null);

    const search = window.location.search;
    const targetPath = search ? `${pathname}${search}` : pathname;

    router.replace(targetPath, { locale: nextLocale });
  };

  const closeMobileMenu = () => {
    setOpenMenuPath(null);
  };

  return (
    <header
      className="sticky top-0 z-40 w-full border-b border-gray-100 bg-white"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          closeMobileMenu();
        }
      }}
    >
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 xl:h-20">
        <Link
          href="/"
          className={`flex min-w-0 flex-1 items-center gap-2 sm:gap-3 xl:flex-none ${focusClass}`}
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

        <nav className="hidden shrink-0 items-center gap-4 text-sm font-semibold text-gray-900 xl:flex">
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

        <div className="flex shrink-0 items-center gap-1 text-gray-700 sm:gap-3 xl:min-w-0 xl:shrink xl:gap-2 2xl:gap-3">
          <div className="hidden xl:block">
            <CustomSelect
              variant="storefront"
              menuMinWidth={120}
              value={locale}
              options={routing.locales.map((availableLocale) => ({
                value: availableLocale,
                label: availableLocale.toUpperCase(),
              }))}
              onChange={handleLocaleChange}
              ariaLabel={t('language')}
              className="w-auto"
              buttonClassName={`w-12 cursor-pointer rounded-lg border border-gray-200 bg-white px-1 py-1 text-xs hover:border-brand sm:w-auto sm:px-2 sm:text-sm ${focusClass}`}
            />
          </div>

          <div className="hidden xl:block">
            <ThemeToggle />
          </div>

          <HeaderSearch onOpen={closeMobileMenu} />

          <div className="hidden min-w-0 xl:block">
            <AuthButtons />
          </div>

          <Link
            href="/favorites"
            onClick={closeMobileMenu}
            aria-label={
              favoritesCount > 0
                ? t('favoritesCount', { count: favoritesCount })
                : t('favorites')
            }
            aria-current={pathname === '/favorites' ? 'page' : undefined}
            className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center transition hover:text-brand ${focusClass}`}
          >
            <FavoriteIcon />
            {favoritesCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-charcoal"
              >
                {favoritesCount > 99 ? '99+' : favoritesCount}
              </span>
            )}
          </Link>

          <Link
            href="/cart"
            className={`relative inline-flex h-10 w-10 shrink-0 items-center justify-center transition hover:text-brand ${focusClass}`}
            aria-label={
              hydrated && totalCount > 0
                ? `${t('cart')}: ${totalCount}`
                : t('cart')
            }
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
              <span
                aria-hidden="true"
                className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-charcoal"
              >
                {totalCount > 99 ? '99+' : totalCount}
              </span>
            )}
          </Link>

          <button
            type="button"
            className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-gray-100 xl:hidden ${focusClass}`}
            aria-label={isMobileMenuOpen ? t('closeMenu') : t('openMenu')}
            aria-expanded={isMobileMenuOpen}
            ref={menuButtonRef}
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
        className={`max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-gray-100 bg-white px-4 py-3 xl:hidden ${isMobileMenuOpen ? 'block' : 'hidden'}`}
      >
        <nav
          aria-label={t('openMenu')}
          className="flex flex-col gap-1 text-sm font-semibold text-gray-900"
        >
          {(
            [
              ['/catalog', 'catalog'],
              ['/catalog?new=true', 'newArrivals'],
              ['/catalog?sale=true', 'promotions'],
            ] as const
          ).map(([href, label]) => (
            <Link
              key={href}
              href={href}
              onClick={closeMobileMenu}
              className={`flex min-h-11 items-center rounded-lg px-2 hover:bg-gray-100 ${focusClass}`}
            >
              {t(label)}
            </Link>
          ))}
          {(
            [
              ['/about', 'about'],
              ['/contacts', 'contacts'],
            ] as const
          ).map(([href, label]) => (
            <Link
              key={href}
              href={href}
              onClick={closeMobileMenu}
              className={`flex min-h-11 items-center rounded-lg px-2 hover:bg-gray-100 ${focusClass}`}
            >
              {t(label)}
            </Link>
          ))}
        </nav>
        <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 border-t border-gray-100 pt-3 min-[400px]:grid-cols-2">
          <div className="flex min-h-10 min-w-0 items-center justify-center gap-1 rounded-lg border border-gray-200 px-2 text-xs font-semibold text-gray-700">
            <span>{t('language')}:</span>
            <CustomSelect
              variant="storefront"
              menuMinWidth={120}
              value={locale}
              options={routing.locales.map((availableLocale) => ({
                value: availableLocale,
                label: availableLocale.toUpperCase(),
              }))}
              onChange={handleLocaleChange}
              ariaLabel={t('language')}
              className="min-w-0 flex-1"
              buttonClassName={`min-w-0 cursor-pointer rounded bg-transparent py-1 ${focusClass}`}
            />
          </div>
          <ThemeToggle showLabel />
        </div>
        <div className="mt-2">
          <AuthButtons mobile onNavigate={closeMobileMenu} />
        </div>
      </div>
    </header>
  );
};
