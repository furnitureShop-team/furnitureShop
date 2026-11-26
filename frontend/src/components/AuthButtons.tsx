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

interface AuthButtonsProps {
  mobile?: boolean;
  onNavigate?: () => void;
}

export function AuthButtons({ mobile = false, onNavigate }: AuthButtonsProps) {
  const t = useTranslations('Auth');
  const { user, isInitialized, logout } = useAuthStore();
  const mounted = useMounted();

  const focusClass =
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

  if (!mounted || !isInitialized) {
    return (
      <div
        aria-busy="true"
        className={`h-10 animate-pulse rounded-lg bg-gray-200 ${mobile ? 'w-full' : 'w-32'}`}
      />
    );
  }

  if (mobile) {
    const actionClass = `inline-flex min-h-10 min-w-0 items-center justify-center rounded-lg border px-3 py-2 text-center text-xs font-semibold break-words ${focusClass}`;
    return (
      <div className="grid w-full min-w-0 grid-cols-2 gap-2">
        {user ? (
          <>
            {(user.role === 'ADMIN' || user.role === 'MANAGER') && (
              <Link
                href="/admin"
                onClick={onNavigate}
                className={`${actionClass} border-gray-200 bg-gray-100 text-charcoal hover:bg-gray-200`}
              >
                {t('admin')}
              </Link>
            )}
            {(user.role === 'WAREHOUSE' || user.role === 'ADMIN') && (
              <Link
                href="/admin/warehouse"
                onClick={onNavigate}
                className={`${actionClass} border-gray-200 bg-brand text-charcoal hover:bg-brand-hover`}
              >
                {t('warehouse')}
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                void logout();
              }}
              className={`${actionClass} cursor-pointer border-red-200 text-red-500 hover:bg-red-50 hover:text-red-700 ${user.role === 'USER' ? 'col-span-2' : ''}`}
            >
              {t('logout')}
            </button>
          </>
        ) : (
          <>
            <Link
              href="/login"
              onClick={onNavigate}
              className={`${actionClass} border-gray-300 text-charcoal hover:border-brand hover:text-brand`}
            >
              {t('login')}
            </Link>
            <Link
              href="/register"
              onClick={onNavigate}
              className={`${actionClass} border-transparent bg-brand text-charcoal hover:bg-brand-hover`}
            >
              {t('register')}
            </Link>
          </>
        )}
      </div>
    );
  }

  if (user) {
    return (
      <div className="flex min-w-0 items-center gap-2 2xl:gap-4">
        <span className="min-w-0 max-w-32 truncate text-sm font-medium hidden lg:block text-charcoal">
          {user.displayName || user.username}
        </span>

        {(user.role === 'ADMIN' || user.role === 'MANAGER') && (
          <Link
            href="/admin"
            className={`hidden shrink-0 md:inline-flex items-center justify-center px-4 py-2 text-sm font-bold text-charcoal bg-gray-100 border border-gray-200 rounded-lg hover:bg-gray-200 transition-all duration-200 ${focusClass}`}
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
          className={`shrink-0 px-4 py-2 text-sm font-semibold text-red-500 border border-red-200 rounded-lg hover:bg-red-50 hover:text-red-700 transition-all duration-200 ${focusClass}`}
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
