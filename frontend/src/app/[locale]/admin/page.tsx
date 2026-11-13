'use client';

import { useTranslations } from 'next-intl';
import { useAuthStore } from '@/store/useAuthStore';
import ManagerDashboard from '@/components/ManagerDashboard/ManagerDashboard';

export default function AdminPage() {
  const t = useTranslations('AdminAuth');
  const user = useAuthStore((state) => state.user);

  if (!user) {
    return null;
  }

  if (user.role === 'MANAGER') {
    return <ManagerDashboard />;
  }

  return (
    <div>
      <h1 className="text-3xl font-bold text-gray-900">
        {t('dashboard')}
      </h1>

      <p className="mt-2 text-gray-600">
        {t('welcome', {
          name: user.displayName || user.username,
        })}
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <p className="text-sm text-gray-500">
            {t('currentRole')}
          </p>

          <p className="mt-2 text-2xl font-bold text-gray-900">
            {t(`roles.${user.role}`)}
          </p>
        </div>
      </div>
    </div>
  );
}
