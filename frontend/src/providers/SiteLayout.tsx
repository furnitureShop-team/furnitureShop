'use client';

import { usePathname } from 'next/navigation';
import { Header } from '@/widgets/Header/Header';
import { Footer } from '@/widgets/Footer/Footer';
import { StoreContactsProvider } from '@/providers/StoreContactsProvider';
import { StorefrontThemeProvider } from '@/providers/StorefrontThemeProvider';

interface SiteLayoutProps {
  children: React.ReactNode;
}

export default function SiteLayout({ children }: SiteLayoutProps) {
  const pathname = usePathname();

  const segments = pathname.split('/').filter(Boolean);
  const isAdminPage =
    segments[0] === 'admin' || (segments.length > 1 && segments[1] === 'admin');

  if (isAdminPage) {
    return children;
  }

  const isWarehouseRedirect =
    segments.length === 2 && segments[1] === 'warehouse';

  return (
    <StoreContactsProvider>
      <StorefrontThemeProvider>
        <div className={isWarehouseRedirect ? undefined : 'storefront'}>
          <Header />

          <main id="main-content" className="flex-grow">
            {children}
          </main>

          <Footer />
        </div>
      </StorefrontThemeProvider>
    </StoreContactsProvider>
  );
}
