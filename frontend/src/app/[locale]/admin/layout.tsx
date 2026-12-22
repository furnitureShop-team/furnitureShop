'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { useRouter } from '@/i18n/navigation';
import { useAuthStore } from '@/store/useAuthStore';
import AdminSidebar from '@/widgets/AdminSidebar/AdminSidebar';
import AdminHeader from '@/widgets/AdminHeader/AdminHeader';
import { StaffRealtimeProvider } from '@/providers/StaffRealtimeProvider';

interface AdminLayoutProps {
  children: ReactNode;
}

const ADMIN_ONLY_PATHS = [
  '/admin/products',
  '/admin/categories',
  '/admin/users',
  '/admin/banners',
  '/admin/analytics',
  '/admin/contacts',
];

export default function AdminLayout({ children }: AdminLayoutProps) {
  const t = useTranslations('AdminAuth');
  const router = useRouter();
  const pathname = usePathname();

  const user = useAuthStore((state) => state.user);
  const isInitialized = useAuthStore((state) => state.isInitialized);

  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const isLoginPage = pathname.endsWith('/admin/login');

  const isStaff =
    user?.role === 'ADMIN' ||
    user?.role === 'MANAGER' ||
    user?.role === 'WAREHOUSE';

  const isWarehousePage = pathname.includes('/admin/warehouse');
  const isWarehouseForbidden = isWarehousePage && user?.role === 'MANAGER';

  const isAdminOnlyPage = ADMIN_ONLY_PATHS.some((path) =>
    pathname.includes(path),
  );

  useEffect(() => {
    if (!isInitialized || isLoginPage) {
      return;
    }

    if (!isStaff) {
      router.replace('/admin/login');
      return;
    }

    if (user?.role === 'WAREHOUSE' && !isWarehousePage) {
      router.replace('/admin/warehouse');
      return;
    }

    if (isWarehouseForbidden) {
      router.replace('/admin');
      return;
    }

    if (user?.role === 'MANAGER' && isAdminOnlyPage) {
      router.replace('/admin');
    }
  }, [
    isAdminOnlyPage,
    isInitialized,
    isLoginPage,
    isWarehousePage,
    isWarehouseForbidden,
    isStaff,
    router,
    user,
  ]);

  if (isLoginPage) {
    return <div className="admin-dark">{children}</div>;
  }

  if (!isInitialized) {
    return (
      <div className="admin-dark flex min-h-screen items-center justify-center">
        <p className="text-gray-600">{t('checkingSession')}</p>
      </div>
    );
  }

  if (!user || !isStaff) {
    return null;
  }

  if (user.role === 'WAREHOUSE' && !isWarehousePage) {
    return null;
  }

  if (isWarehouseForbidden) {
    return null;
  }

  if (user.role === 'MANAGER' && isAdminOnlyPage) {
    return null;
  }

  return (
    <StaffRealtimeProvider>
      <div className="admin-dark flex min-h-screen">
        <AdminSidebar
          role={user.role}
          isOpen={isMenuOpen}
          onClose={() => setIsMenuOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          <AdminHeader
            onMenuClick={() => setIsMenuOpen((current) => !current)}
          />

          <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
        </div>
      </div>
    </StaffRealtimeProvider>
  );
}
