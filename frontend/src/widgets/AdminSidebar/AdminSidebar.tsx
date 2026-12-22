'use client';

import { usePathname } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import type { UserRole } from '@/types/auth';
import { useTranslations } from 'next-intl';

interface AdminSidebarProps {
  role: UserRole;
  isOpen: boolean;
  onClose: () => void;
}

interface NavigationItem {
  href: string;
  labelKey: string;
  roles: UserRole[];
}

const navigationItems: NavigationItem[] = [
  {
    href: '/admin',
    labelKey: 'dashboard',
    roles: ['ADMIN', 'MANAGER'],
  },
  {
    href: '/admin/warehouse',
    labelKey: 'warehouse',
    roles: ['ADMIN', 'WAREHOUSE'],
  },
  {
    href: '/admin/products',
    labelKey: 'products',
    roles: ['ADMIN'],
  },
  {
    href: '/admin/categories',
    labelKey: 'categories',
    roles: ['ADMIN'],
  },
  {
    href: '/admin/orders',
    labelKey: 'orders',
    roles: ['ADMIN', 'MANAGER'],
  },
  {
    href: '/admin/support',
    labelKey: 'support',
    roles: ['ADMIN', 'MANAGER'],
  },
  {
    href: '/admin/users',
    labelKey: 'users',
    roles: ['ADMIN'],
  },
  {
    href: '/admin/banners',
    labelKey: 'banners',
    roles: ['ADMIN'],
  },
  {
    href: '/admin/analytics',
    labelKey: 'analytics',
    roles: ['ADMIN'],
  },
  {
    href: '/admin/contacts',
    labelKey: 'contacts',
    roles: ['ADMIN'],
  },
];

export default function AdminSidebar({
  role,
  isOpen,
  onClose,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const t = useTranslations('AdminNavigation');

  const availableItems = navigationItems.filter((item) =>
    item.roles.includes(role),
  );

  const isActive = (href: string) => {
    if (href === '/admin') {
      return /\/admin\/?$/.test(pathname);
    }

    return pathname.includes(href);
  };

  return (
    <>
      {isOpen && (
        <button
          type="button"
          aria-label={t('closeMenu')}
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-gray-950 text-white transition-transform duration-300 lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-20 items-center border-b border-white/10 px-6">
          <Link href="/admin" onClick={onClose} className="text-xl font-bold">
            {t('brand')}
          </Link>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-4">
          {availableItems.map((item) => {
            const active = isActive(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`block rounded-xl px-4 py-3 text-sm font-medium transition ${
                  active
                    ? 'bg-white text-gray-950'
                    : 'text-gray-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {t(`items.${item.labelKey}`)}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4">
          <Link
            href="/"
            onClick={onClose}
            className="mb-4 flex min-h-11 items-center rounded-xl border border-white/20 px-4 py-3 text-sm font-medium text-gray-200 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {t('goToStore')}
          </Link>

          <p className="text-xs uppercase tracking-wider text-gray-500">
            {t('role')}
          </p>

          <p className="mt-1 text-sm font-medium">{t(`roles.${role}`)}</p>
        </div>
      </aside>
    </>
  );
}
