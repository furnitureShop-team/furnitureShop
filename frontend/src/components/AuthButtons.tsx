'use client';

import { Link } from '@/i18n/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import { useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};
function useMounted() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

export function AuthButtons() {
  const t = useTranslations('Auth');
  const { user, isInitialized, logout } = useAuthStore();
  const mounted = useMounted();

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

  if (!mounted || !isInitialized) {
    return <div className="w-32 h-9 animate-pulse bg-gray-200 rounded-lg" />;
  }

  if (user) {
    return (
      <div className="flex items-center gap-4">
        <span className="text-sm font-medium hidden lg:block text-charcoal">
          {user.displayName || user.username}
        </span>

        {(user.role === 'ADMIN' || user.role === 'MANAGER') && (
          <Link
            href="/admin"
            className={`hidden md:inline-flex items-center justify-center px-4 py-2 text-sm font-bold text-charcoal bg-gray-100 border border-gray-200 rounded-lg hover:bg-gray-200 transition-all duration-200 ${focusClass}`}
          >
            {t('admin')}
          </Link>
        )}

        {(user.role === 'WAREHOUSE' || user.role === 'ADMIN') && (
          <Link
            href="/admin/warehouse"
            className={`md:hidden px-3 py-2 text-sm font-bold text-charcoal bg-brand rounded-lg hover:bg-brand-hover transition-all duration-200 ${focusClass}`}
          >
            {t('warehouse')}
          </Link>
        )}

        <button
          type="button"
          onClick={() => logout()}
          className={`px-4 py-2 text-sm font-semibold text-red-500 border border-red-200 rounded-lg hover:bg-red-50 hover:text-red-700 transition-all duration-200 ${focusClass}`}
        >
          {t('logout')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <Link
        href="/login"
        className={`px-4 py-2 text-sm font-semibold text-charcoal border border-gray-300 rounded-lg hover:border-brand hover:text-brand transition-all duration-200 ${focusClass}`}
      >
        {t('login')}
      </Link>
      <Link
        href="/register"
        className={`px-4 py-2 text-sm font-bold text-charcoal bg-brand rounded-lg hover:bg-brand-hover transition-all duration-200 shadow-sm ${focusClass}`}
      >
        {t('register')}
      </Link>
    </div>
  );
}
