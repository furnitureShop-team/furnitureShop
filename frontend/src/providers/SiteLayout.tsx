'use client';

import { usePathname } from 'next/navigation';
import { Header } from '@/widgets/Header/Header';
import { Footer } from '@/widgets/Footer/Footer';

interface SiteLayoutProps {
  children: React.ReactNode;
}

export default function SiteLayout({ children }: SiteLayoutProps) {
  const pathname = usePathname();

  const isAdminPage = pathname.includes('/admin');

  if (isAdminPage) {
    return children;
  }

  return (
    <>
      <Header />

      <main id="main-content" className="flex-grow">
        {children}
      </main>

      <Footer />
    </>
  );
}
