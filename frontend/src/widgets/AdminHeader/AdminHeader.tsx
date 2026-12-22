'use client';

import { routing } from '@/i18n/routing';
import { usePathname, useRouter } from '@/i18n/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { hasLocale, useLocale, useTranslations } from 'next-intl';
import { CustomSelect } from '@/components/CustomSelect';
import NotificationBell from '@/widgets/AdminNotifications/NotificationBell';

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
        <NotificationBell />

        <label className="sr-only" htmlFor="admin-language">
          {t('language')}
        </label>

        <CustomSelect
          id="admin-language"
          value={locale}
          ariaLabel={t('language')}
          options={routing.locales.map((availableLocale) => ({
            value: availableLocale,
            label: availableLocale.toUpperCase(),
          }))}
          onChange={(nextLocale) => {
            if (!hasLocale(routing.locales, nextLocale)) return;

            const search = window.location.search;
            const targetPath = search ? `${pathname}${search}` : pathname;

            router.replace(targetPath, { locale: nextLocale });
          }}
          // Same 40 px height and look as the bell and the logout button; the
          // menu is wider than the trigger so "RU" and its check mark fit.
          className="w-auto! shrink-0"
          buttonClassName="h-10 min-h-10! gap-1.5 rounded-lg! border-(--admin-border)! px-3! py-0! text-gray-700 shadow-none! hover:border-gray-400!"
          menuMinWidth={104}
        />

        <button
          type="button"
          onClick={handleLogout}
          className="flex h-10 items-center rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 transition hover:border-gray-400 sm:px-4"
        >
          {t('logout')}
        </button>
      </div>
    </header>
  );
}
