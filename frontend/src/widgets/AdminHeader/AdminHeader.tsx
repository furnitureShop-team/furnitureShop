'use client';

import { routing } from '@/i18n/routing';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { hasLocale, useLocale, useTranslations } from 'next-intl';

interface AdminHeaderProps {
  onMenuClick: () => void;
}

export default function AdminHeader({ onMenuClick }: AdminHeaderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const locale = useLocale();
  const t = useTranslations('AdminNavigation');

  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);

  const handleLogout = async () => {
    await logout();
    router.replace('/admin/login');
  };

  return (
    <header className="flex min-h-20 items-center justify-between border-b border-gray-200 bg-white px-4 sm:px-6">
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label={t('openMenu')}
          className="flex size-10 items-center justify-center rounded-lg border border-gray-200 text-xl lg:hidden"
        >
          ☰
        </button>

        <div>
          <p className="font-semibold text-gray-900">
            {user?.displayName || user?.username}
          </p>

          <p className="text-xs text-gray-500">
            {user?.role ? t(`roles.${user.role}`) : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <label className="sr-only" htmlFor="admin-language">
          {t('language')}
        </label>
        <select
          id="admin-language"
          value={locale}
          onChange={(event) => {
            const nextLocale = event.target.value;
            if (!hasLocale(routing.locales, nextLocale)) return;

            const search = window.location.search;
            const targetPath = search ? `${pathname}${search}` : pathname;

            router.replace(targetPath, { locale: nextLocale });
          }}
          aria-label={t('language')}
          className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm text-gray-700 hover:border-gray-400"
        >
          {routing.locales.map((availableLocale) => (
            <option key={availableLocale} value={availableLocale}>
              {availableLocale.toUpperCase()}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleLogout}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-100 sm:px-4"
        >
          {t('logout')}
        </button>
      </div>
    </header>
  );
}
