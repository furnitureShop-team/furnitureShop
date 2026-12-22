'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { Header } from '@/widgets/Header/Header';
import { Footer } from '@/widgets/Footer/Footer';
import { StoreContactsProvider } from '@/providers/StoreContactsProvider';
import { StorefrontThemeProvider } from '@/providers/StorefrontThemeProvider';
import SupportChat from '@/widgets/SupportChat/SupportChat';

interface SiteLayoutProps {
  children: ReactNode;
}

export default function SiteLayout({ children }: SiteLayoutProps) {
  const pathname = usePathname();

  const segments = pathname.split('/').filter(Boolean);
  const isAdminPage =
    segments[0] === 'admin' || (segments.length > 1 && segments[1] === 'admin');

  if (isAdminPage) {
    return children;
  }

  return (
    <StoreContactsProvider>
      <StorefrontThemeProvider>
        <div className="storefront">
          <Header />

          <main id="main-content" className="flex-grow">
            {children}
          </main>

          <Footer />

          <SupportChat />
        </div>
      </StorefrontThemeProvider>
    </StoreContactsProvider>
  );
}
