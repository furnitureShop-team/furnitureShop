import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePathname } from 'next/navigation';
import SiteLayout from '@/providers/SiteLayout';
import AboutPage from '@/app/[locale]/about/page';
import ContactsPage from '@/app/[locale]/contacts/page';
import CatalogPage from '@/app/[locale]/catalog/page';
import { NextIntlClientProvider } from 'next-intl';
import { getAboutContent, getProductsPage } from '@/lib/serverApi.ts';

vi.mock('next/navigation', () => ({
  usePathname: vi.fn(),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) => (key: string) =>
    namespace + '.' + key,
  getLocale: async () => 'ru',
}));

vi.mock('@/lib/serverApi.ts', () => ({
  getProductsPage: vi.fn(),
  getAboutContent: vi.fn(),
}));

vi.mock('@/lib/contactsApi', () => ({
  getPublicContacts: vi.fn().mockResolvedValue({
    contacts: [],
    socialLinks: [],
  }),
}));

vi.mock('@/widgets/Header/Header', () => ({
  Header: () => <header />,
}));

vi.mock('@/widgets/Footer/Footer', () => ({
  Footer: () => <footer />,
}));

vi.mock('@/providers/StorefrontThemeProvider', () => ({
  StorefrontThemeProvider: ({ children }: { children: ReactNode }) => (
    <>{children}</>
  ),
}));

vi.mock('@/components/ProductCard', () => ({
  ProductCard: () => null,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props} />
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(usePathname).mockReturnValue('/ru/catalog');
  vi.mocked(getProductsPage).mockResolvedValue({
    data: [],
    total: 0,
    page: 1,
    limit: 25,
    totalPages: 0,
  });
  vi.mocked(getAboutContent).mockResolvedValue({
    title: 'About.title',
    description: 'About.description',
    highlights: [],
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function expectSingleMain(container: HTMLElement) {
  expect(container.querySelectorAll('main, [role="main"]')).toHaveLength(1);

  const main = screen.getByRole('main');

  expect(main.id).toBe('main-content');
  expect(main.querySelector('main, [role="main"]')).toBeNull();
}

describe('storefront main landmarks', () => {
  it.each([
    {
      route: 'catalog',
      heading: 'Catalog.title',
      createPage: () => CatalogPage({ searchParams: Promise.resolve({}) }),
    },
    {
      route: 'about',
      heading: 'About.title',
      createPage: AboutPage,
    },
    {
      route: 'contacts',
      heading: 'Contacts.title',
      createPage: () => <ContactsPage />,
    },
  ])(
    'keeps the layout main on $route',
    async ({ route, heading, createPage }) => {
      vi.mocked(usePathname).mockReturnValue('/ru/' + route);
      const page = await createPage();
      const messages = {
        Contacts: {
          title: 'Contacts.title',
          subtitle: 'Contacts.subtitle',
        },
      };

      const { container } = render(
        <NextIntlClientProvider locale="ru" messages={messages}>
          <SiteLayout>{page}</SiteLayout>
        </NextIntlClientProvider>,
      );

      if (route === 'contacts') {
        await waitFor(() =>
          expect(container.querySelector('[aria-busy="false"]')).toBeTruthy(),
        );
      }

      expectSingleMain(container);
      expect(
        screen.getByRole('heading', { level: 1, name: heading }),
      ).toBeTruthy();
    },
  );

  it('keeps one main when the catalog API fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(getProductsPage).mockRejectedValueOnce(
      new Error('API unavailable'),
    );

    const page = await CatalogPage({ searchParams: Promise.resolve({}) });
    const { container } = render(<SiteLayout>{page}</SiteLayout>);

    expectSingleMain(container);
    expect(screen.getByText('Catalog.loadErrorTitle')).toBeTruthy();
  });
});
